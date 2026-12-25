-- Connect Med — plantão médico + despacho sequencial da consulta agora.
-- Adaptado à arquitetura real (Next.js + Supabase/PostgreSQL, sem Express/
-- Socket.IO): o "realtime" é polling curto das RPCs abaixo e TODA a regra
-- de fila/concorrência vive no banco, em transações com travas físicas.
-- Constantes do módulo (ajustáveis só aqui, numa nova migration):
--   oferta 25s · espera global 300s · heartbeat válido 90s · 3 misses pausa.
-- Pagamento continua gate: só despacha consulta 'paid' ou 'waived' (teste
-- do perfil liberado). Nada aqui automatiza prescrição ou diagnóstico.
-- Migration aditiva/idempotente. Rodar no SQL Editor do projeto conect-med.

-- 1) Consulta agora em busca ainda não tem médico: professional_id vira
--    opcional e o aceite grava o médico (antes disso ninguém vê prontuário).
alter table public.appointments alter column professional_id drop not null;
alter table public.appointments add column if not exists search_expires_at timestamptz;
alter table public.appointments add column if not exists end_reason text;
alter table public.appointments add column if not exists video_room_id uuid;

-- 2) Plantão do profissional aprovado.
create table if not exists public.doctor_shifts (
  professional_id uuid primary key references public.professionals (id) on delete cascade,
  is_on_call boolean not null default false,
  is_busy boolean not null default false,
  on_call_since timestamptz,
  last_heartbeat timestamptz,
  last_offer_at timestamptz,
  consecutive_misses integer not null default 0 check (consecutive_misses >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists doctor_shifts_queue_idx
  on public.doctor_shifts (last_offer_at)
  where is_on_call = true and is_busy = false;

-- 3) Ofertas sequenciais: no máximo 1 alerta ativo por consulta e por médico.
create table if not exists public.consultation_offers (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  professional_id uuid not null references public.professionals (id) on delete cascade,
  attempt_number integer not null check (attempt_number > 0),
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','expired','cancelled')),
  reject_reason text check (reject_reason in ('indisponivel_momento','fora_perfil','pausa')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz,
  unique (appointment_id, professional_id)
);
create unique index if not exists consultation_offers_one_pending_per_appointment
  on public.consultation_offers (appointment_id) where status = 'pending';
create unique index if not exists consultation_offers_one_pending_per_doctor
  on public.consultation_offers (professional_id) where status = 'pending';
create index if not exists consultation_offers_pending_expires_idx
  on public.consultation_offers (expires_at) where status = 'pending';

-- 4) Trilha imutável de auditoria do despacho (sem PII no metadata).
create table if not exists public.consultation_dispatch_events (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  offer_id uuid references public.consultation_offers (id) on delete set null,
  actor_user_id uuid references public.users (id) on delete set null,
  event_type text not null check (event_type in
    ('requested','offered','rejected','offer_expired','accepted','cancelled','completed','queue_expired')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists dispatch_events_appointment_idx
  on public.consultation_dispatch_events (appointment_id, created_at);

alter table public.doctor_shifts enable row level security;
alter table public.consultation_offers enable row level security;
alter table public.consultation_dispatch_events enable row level security;
revoke all on public.doctor_shifts, public.consultation_offers,
  public.consultation_dispatch_events from anon, authenticated;
grant select on public.doctor_shifts, public.consultation_offers to authenticated;
grant select on public.consultation_dispatch_events to authenticated;
drop policy if exists doctor_shifts_select_own on public.doctor_shifts;
create policy doctor_shifts_select_own on public.doctor_shifts for select
  using (public.is_admin() or professional_id in
    (select id from public.professionals where user_id = auth.uid()));
drop policy if exists consultation_offers_select_own on public.consultation_offers;
create policy consultation_offers_select_own on public.consultation_offers for select
  using (public.is_admin() or professional_id in
    (select id from public.professionals where user_id = auth.uid()));
drop policy if exists dispatch_events_select_admin on public.consultation_dispatch_events;
create policy dispatch_events_select_admin on public.consultation_dispatch_events
  for select using (public.is_admin());

-- Helper interno de auditoria (cliente nunca escreve direto).
create or replace function public.log_dispatch_event(
  p_appointment_id uuid, p_offer_id uuid, p_event_type text, p_metadata jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
  insert into public.consultation_dispatch_events
    (appointment_id, offer_id, actor_user_id, event_type, metadata)
  values (p_appointment_id, p_offer_id, auth.uid(), p_event_type, coalesce(p_metadata, '{}'::jsonb));
$$;
revoke all on function public.log_dispatch_event(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- 5) Dispatcher: oferta ao plantonista elegível mais ocioso (longest-idle).
--    Ordem de locks: appointments -> consultation_offers -> doctor_shifts.
create or replace function public.dispatch_next_doctor(p_appointment_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_apt public.appointments%rowtype;
  v_professional_id uuid;
  v_offer_id uuid;
  v_attempt integer;
  v_expires timestamptz;
begin
  select * into v_apt from public.appointments where id = p_appointment_id for update;
  if not found or v_apt.kind <> 'urgent' or v_apt.status <> 'waiting'
     or v_apt.payment_status not in ('paid','waived') then
    return null;
  end if;
  -- Pagamento confirmado pelo webhook pode não ter aberto a janela de busca.
  if v_apt.search_expires_at is null then
    update public.appointments set search_expires_at = now() + interval '300 seconds'
     where id = p_appointment_id returning * into v_apt;
  end if;
  if v_apt.search_expires_at <= now() then
    update public.consultation_offers set status = 'cancelled', responded_at = now()
     where appointment_id = p_appointment_id and status = 'pending';
    update public.appointments
       set status = 'cancelled', end_reason = 'global_timeout',
           cancel_reason = 'nenhum médico aceitou a tempo'
     where id = p_appointment_id;
    perform public.log_dispatch_event(p_appointment_id, null, 'queue_expired', '{}'::jsonb);
    return null;
  end if;
  if exists (select 1 from public.consultation_offers
              where appointment_id = p_appointment_id and status = 'pending') then
    return null;
  end if;

  select ds.professional_id into v_professional_id
    from public.doctor_shifts ds
    join public.professionals pr on pr.id = ds.professional_id
   where ds.is_on_call and not ds.is_busy
     and ds.last_heartbeat > now() - interval '90 seconds'
     and pr.approved and pr.status = 'approved'
     and (pr.specialty_id = v_apt.specialty_id
          or v_apt.specialty_id = any(coalesce(pr.specialty_ids, '{}')))
     and not exists (select 1 from public.consultation_offers o
                      where o.appointment_id = p_appointment_id
                        and o.professional_id = ds.professional_id)
     and not exists (select 1 from public.consultation_offers o
                      where o.professional_id = ds.professional_id and o.status = 'pending')
     and not exists (select 1 from public.appointments ap
                      where ap.professional_id = ds.professional_id
                        and ap.status = 'in_progress')
   order by coalesce(ds.last_offer_at, ds.on_call_since, '1970-01-01'::timestamptz) asc
   limit 1
   for update of ds skip locked;
  if v_professional_id is null then return null; end if;

  select count(*) + 1 into v_attempt from public.consultation_offers
   where appointment_id = p_appointment_id;
  v_expires := least(now() + interval '25 seconds', v_apt.search_expires_at);
  begin
    insert into public.consultation_offers
      (appointment_id, professional_id, attempt_number, expires_at)
    values (p_appointment_id, v_professional_id, v_attempt, v_expires)
    returning id into v_offer_id;
  exception when unique_violation then
    return null; -- corrida perdida: próximo ciclo reavalia
  end;
  update public.doctor_shifts
     set last_offer_at = now(), updated_at = now()
   where professional_id = v_professional_id;
  perform public.log_dispatch_event(p_appointment_id, v_offer_id, 'offered',
    jsonb_build_object('attempt', v_attempt));
  return v_offer_id;
end;
$$;
revoke all on function public.dispatch_next_doctor(uuid) from public, anon, authenticated;

-- Despacha todas as buscas aguardando (plantão ligou / consulta terminou).
create or replace function public.dispatch_waiting_searches()
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  for v_id in
    select id from public.appointments
     where kind = 'urgent' and status = 'waiting'
       and payment_status in ('paid','waived')
     order by created_at asc
  loop
    perform public.dispatch_next_doctor(v_id);
  end loop;
end;
$$;
revoke all on function public.dispatch_waiting_searches() from public, anon, authenticated;

-- 6) Sweeper persistente no banco (sem setTimeout): chamado a cada polling
--    de paciente/médico (2-5s). Opcional em produção: pg_cron a cada minuto
--    chamando select public.sweep_dispatch(); como rede de segurança.
create or replace function public.sweep_dispatch()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_appointment_id uuid;
  v_offer public.consultation_offers%rowtype;
  v_misses integer;
begin
  -- Ofertas vencidas: expira, conta miss, auto-pausa com 3 e redistribui.
  for v_appointment_id in
    select distinct appointment_id from public.consultation_offers
     where status = 'pending' and expires_at <= now()
     order by appointment_id
  loop
    perform 1 from public.appointments where id = v_appointment_id for update;
    for v_offer in
      select * from public.consultation_offers
       where appointment_id = v_appointment_id and status = 'pending'
         and expires_at <= now()
       for update skip locked
    loop
      update public.consultation_offers
         set status = 'expired', responded_at = now() where id = v_offer.id;
      update public.doctor_shifts
         set consecutive_misses = consecutive_misses + 1, updated_at = now()
       where professional_id = v_offer.professional_id
       returning consecutive_misses into v_misses;
      if coalesce(v_misses, 0) >= 3 then
        update public.doctor_shifts
           set is_on_call = false, on_call_since = null, updated_at = now()
         where professional_id = v_offer.professional_id;
        update public.professionals set online = false
         where id = v_offer.professional_id;
      end if;
      perform public.log_dispatch_event(v_appointment_id, v_offer.id, 'offer_expired',
        jsonb_build_object('attempt', v_offer.attempt_number,
                           'consecutive_misses', coalesce(v_misses, 0),
                           'auto_paused', coalesce(v_misses, 0) >= 3));
    end loop;
    perform public.dispatch_next_doctor(v_appointment_id);
  end loop;

  -- Buscas pagas/liberadas sem oferta ativa: despacha ou encerra no timeout.
  perform public.dispatch_waiting_searches();

  -- Heartbeat vencido sai da vitrine "online" (elegibilidade já barra).
  update public.professionals pr set online = false
    from public.doctor_shifts ds
   where ds.professional_id = pr.id and pr.online
     and (not ds.is_on_call or ds.is_busy
          or ds.last_heartbeat is null
          or ds.last_heartbeat <= now() - interval '90 seconds');
end;
$$;
revoke all on function public.sweep_dispatch() from public, anon;
grant execute on function public.sweep_dispatch() to authenticated;

-- 7) Plantão: ligar/desligar + heartbeat (só profissional aprovado).
create or replace function public.set_doctor_shift(p_active boolean)
returns table (is_on_call boolean, is_busy boolean, consecutive_misses integer, server_now timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_professional_id uuid;
  v_offer public.consultation_offers%rowtype;
begin
  select id into v_professional_id from public.professionals
   where user_id = auth.uid() and approved and status = 'approved';
  if v_professional_id is null then raise exception 'somente profissional aprovado pode entrar de plantão'; end if;

  if not p_active then
    -- Alerta tocando: cancela a oferta e redistribui ao próximo da fila.
    select * into v_offer from public.consultation_offers
     where professional_id = v_professional_id and status = 'pending';
    if found then
      perform 1 from public.appointments where id = v_offer.appointment_id for update;
      update public.consultation_offers
         set status = 'cancelled', responded_at = now()
       where id = v_offer.id and status = 'pending';
      perform public.log_dispatch_event(v_offer.appointment_id, v_offer.id, 'cancelled',
        jsonb_build_object('reason', 'shift_off'));
    end if;
  end if;

  insert into public.doctor_shifts
    (professional_id, is_on_call, is_busy, on_call_since, last_heartbeat, consecutive_misses)
  values (v_professional_id, p_active, false,
          case when p_active then now() end, now(), 0)
  on conflict (professional_id) do update
    set is_on_call = p_active,
        on_call_since = case when p_active and not public.doctor_shifts.is_on_call
                             then now() else public.doctor_shifts.on_call_since end,
        last_heartbeat = now(),
        consecutive_misses = case when p_active then 0
                                  else public.doctor_shifts.consecutive_misses end,
        updated_at = now();
  update public.professionals pr set online = p_active and not ds.is_busy
    from public.doctor_shifts ds
   where ds.professional_id = pr.id and pr.id = v_professional_id;

  if p_active then
    perform public.dispatch_waiting_searches();
  elsif v_offer.id is not null then
    perform public.dispatch_next_doctor(v_offer.appointment_id);
  end if;

  return query select ds.is_on_call, ds.is_busy, ds.consecutive_misses, now()
    from public.doctor_shifts ds where ds.professional_id = v_professional_id;
end;
$$;
revoke all on function public.set_doctor_shift(boolean) from public, anon;
grant execute on function public.set_doctor_shift(boolean) to authenticated;

create or replace function public.doctor_heartbeat()
returns table (is_on_call boolean, is_busy boolean, consecutive_misses integer, server_now timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_professional_id uuid;
begin
  select id into v_professional_id from public.professionals
   where user_id = auth.uid() and approved and status = 'approved';
  if v_professional_id is null then raise exception 'profissional não encontrado'; end if;
  insert into public.doctor_shifts (professional_id, last_heartbeat)
  values (v_professional_id, now())
  on conflict (professional_id) do update
    set last_heartbeat = now(), updated_at = now();
  update public.professionals pr set online = ds.is_on_call and not ds.is_busy
    from public.doctor_shifts ds
   where ds.professional_id = pr.id and pr.id = v_professional_id;
  return query select ds.is_on_call, ds.is_busy, ds.consecutive_misses, now()
    from public.doctor_shifts ds where ds.professional_id = v_professional_id;
end;
$$;
revoke all on function public.doctor_heartbeat() from public, anon;
grant execute on function public.doctor_heartbeat() to authenticated;

-- 8) Paciente pede consulta agora SEM escolher médico: a fila despacha.
create or replace function public.request_urgent_consultation(
  p_specialty_id text, p_reason text, p_method text
) returns table (appointment_id uuid, payment_status text, amount_cents integer)
language plpgsql security definer set search_path = public as $$
declare
  v_patient_id uuid;
  v_amount integer;
  v_waived boolean := false;
  v_id uuid;
begin
  if public.current_role() <> 'patient' then raise exception 'somente paciente pode pedir consulta agora'; end if;
  if coalesce(p_method, 'pix') not in ('pix','card') then raise exception 'forma de pagamento inválida'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'descreva o que você está sentindo'; end if;
  select id into v_patient_id from public.patients
   where user_id = auth.uid() and status = 'active';
  if v_patient_id is null then raise exception 'cadastro de paciente não encontrado'; end if;
  select price_cents into v_amount from public.specialties
   where id = p_specialty_id and active;
  if v_amount is null then raise exception 'especialidade indisponível'; end if;
  select lower(trim(email)) = 'sudosuddry@gmail.com' into v_waived
    from public.users where id = auth.uid();
  v_waived := coalesce(v_waived, false);

  perform public.sweep_dispatch();
  -- Colunas qualificadas (ap.*): payment_status/amount_cents também são
  -- nomes das variáveis de saída desta função (senão: ambiguous).
  if exists (select 1 from public.appointments ap
              where ap.patient_id = v_patient_id and ap.kind = 'urgent'
                and ap.status = 'waiting'
                and ap.payment_status in ('pending','paid','waived')) then
    raise exception 'você já tem uma busca de consulta agora em andamento';
  end if;

  insert into public.appointments (
    patient_id, professional_id, specialty_id, starts_at, status, kind,
    reason, duration_minutes, payment_status, amount_cents, expires_at,
    search_expires_at)
  values (
    v_patient_id, null, p_specialty_id, now(), 'waiting', 'urgent',
    left(trim(p_reason), 500), 30,
    case when v_waived then 'waived' else 'pending' end,
    case when v_waived then 0 else v_amount end,
    case when v_waived then null else now() + interval '30 minutes' end,
    case when v_waived then now() + interval '300 seconds' end)
  returning id into v_id;
  if not v_waived then
    insert into public.payments (appointment_id, amount_cents, method, status, provider)
    values (v_id, greatest(v_amount, 1), coalesce(p_method, 'pix'), 'pending', 'mercado_pago');
  end if;
  perform public.log_dispatch_event(v_id, null, 'requested',
    jsonb_build_object('specialty', p_specialty_id,
                       'payment_status', case when v_waived then 'waived' else 'pending' end));
  -- Teste liberado já entra na fila; pago entra quando o webhook confirmar
  -- (o polling do paciente chama sweep_dispatch e despacha).
  if v_waived then perform public.dispatch_next_doctor(v_id); end if;
  return query select v_id,
    case when v_waived then 'waived' else 'pending' end,
    case when v_waived then 0 else v_amount end;
end;
$$;
revoke all on function public.request_urgent_consultation(text, text, text) from public, anon;
grant execute on function public.request_urgent_consultation(text, text, text) to authenticated;

-- 9) Oferta atual do médico: payload mínimo pré-aceite (LGPD), sem nome,
--    CPF, telefone ou prontuário. Queixa resumida e sanitizada (≤120).
create or replace function public.get_my_offer()
returns table (
  offer_id uuid, appointment_id uuid, specialty_id text,
  complaint_summary text, attempt_number integer,
  expires_at timestamptz, server_now timestamptz
) language plpgsql security definer set search_path = public as $$
begin
  perform public.sweep_dispatch();
  return query
  select o.id, o.appointment_id, ap.specialty_id,
         left(regexp_replace(coalesce(ap.reason, ''), '[0-9]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9]{2}|[0-9]{10,13}|[^[:space:]]+@[^[:space:]]+', '[removido]', 'g'), 120),
         o.attempt_number, o.expires_at, now()
    from public.consultation_offers o
    join public.appointments ap on ap.id = o.appointment_id
    join public.professionals pr on pr.id = o.professional_id
   where pr.user_id = auth.uid() and o.status = 'pending'
   limit 1;
end;
$$;
revoke all on function public.get_my_offer() from public, anon;
grant execute on function public.get_my_offer() to authenticated;

-- 10) Aceitar: só o médico da oferta, só com pagamento confirmado/liberado.
--     Aceites concorrentes: um vence nas travas, o outro recebe erro (409).
create or replace function public.accept_offer(p_offer_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_appointment_id uuid;
  v_offer public.consultation_offers%rowtype;
  v_apt public.appointments%rowtype;
begin
  select appointment_id into v_appointment_id
    from public.consultation_offers where id = p_offer_id;
  if v_appointment_id is null then raise exception 'oferta não encontrada'; end if;
  select * into v_apt from public.appointments
   where id = v_appointment_id for update;
  select * into v_offer from public.consultation_offers
   where id = p_offer_id for update;
  if v_offer.professional_id not in
       (select id from public.professionals where user_id = auth.uid()) then
    raise exception 'oferta de outro profissional';
  end if;
  if v_offer.status <> 'pending' or v_offer.expires_at <= now()
     or v_apt.status <> 'waiting'
     or v_apt.payment_status not in ('paid','waived') then
    raise exception 'oferta expirada ou consulta já atendida';
  end if;
  update public.consultation_offers
     set status = 'accepted', responded_at = now() where id = p_offer_id;
  update public.appointments
     set professional_id = v_offer.professional_id,
         status = 'in_progress', accepted_at = now(),
         video_room_id = gen_random_uuid(),
         video_room = coalesce(video_room, gen_random_uuid()::text)
   where id = v_appointment_id;
  update public.doctor_shifts
     set is_busy = true, consecutive_misses = 0, last_heartbeat = now(), updated_at = now()
   where professional_id = v_offer.professional_id;
  update public.professionals set online = false
   where id = v_offer.professional_id;
  perform public.log_dispatch_event(v_appointment_id, p_offer_id, 'accepted',
    jsonb_build_object('attempt', v_offer.attempt_number));
  return v_appointment_id;
end;
$$;
revoke all on function public.accept_offer(uuid) from public, anon;
grant execute on function public.accept_offer(uuid) to authenticated;

-- 11) Recusar: prova presença (zera misses), 'pausa' desliga o plantão e
--     o próximo da fila é chamado na hora.
create or replace function public.reject_offer(p_offer_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_appointment_id uuid;
  v_offer public.consultation_offers%rowtype;
begin
  if p_reason is not null and p_reason not in ('indisponivel_momento','fora_perfil','pausa') then
    raise exception 'motivo inválido';
  end if;
  select appointment_id into v_appointment_id
    from public.consultation_offers where id = p_offer_id;
  if v_appointment_id is null then raise exception 'oferta não encontrada'; end if;
  perform 1 from public.appointments where id = v_appointment_id for update;
  select * into v_offer from public.consultation_offers
   where id = p_offer_id for update;
  if v_offer.professional_id not in
       (select id from public.professionals where user_id = auth.uid()) then
    raise exception 'oferta de outro profissional';
  end if;
  if v_offer.status <> 'pending' then raise exception 'oferta já respondida'; end if;
  update public.consultation_offers
     set status = 'rejected', reject_reason = p_reason, responded_at = now()
   where id = p_offer_id;
  update public.doctor_shifts
     set consecutive_misses = 0, last_heartbeat = now(),
         is_on_call = case when p_reason = 'pausa' then false else is_on_call end,
         on_call_since = case when p_reason = 'pausa' then null else on_call_since end,
         updated_at = now()
   where professional_id = v_offer.professional_id;
  if p_reason = 'pausa' then
    update public.professionals set online = false where id = v_offer.professional_id;
  end if;
  perform public.log_dispatch_event(v_appointment_id, p_offer_id, 'rejected',
    jsonb_build_object('attempt', v_offer.attempt_number, 'reason', p_reason));
  perform public.dispatch_next_doctor(v_appointment_id);
end;
$$;
revoke all on function public.reject_offer(uuid, text) from public, anon;
grant execute on function public.reject_offer(uuid, text) to authenticated;

-- 12) Paciente acompanha/cancela a busca; nome do médico só após o aceite.
create or replace function public.get_urgent_status(p_appointment_id uuid)
returns table (
  status text, payment_status text, end_reason text,
  professional_name text, attempts integer,
  search_expires_at timestamptz, server_now timestamptz
) language plpgsql security definer set search_path = public as $$
begin
  perform public.sweep_dispatch();
  return query
  select ap.status::text, ap.payment_status, ap.end_reason,
         case when ap.status in ('in_progress','completed') then u.name end,
         (select count(*)::integer from public.consultation_offers o
           where o.appointment_id = ap.id),
         ap.search_expires_at, now()
    from public.appointments ap
    join public.patients pa on pa.id = ap.patient_id
    left join public.professionals pr on pr.id = ap.professional_id
    left join public.users u on u.id = pr.user_id
   where ap.id = p_appointment_id and pa.user_id = auth.uid();
end;
$$;
revoke all on function public.get_urgent_status(uuid) from public, anon;
grant execute on function public.get_urgent_status(uuid) to authenticated;

create or replace function public.cancel_urgent_search(p_appointment_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_apt public.appointments%rowtype;
begin
  select * into v_apt from public.appointments
   where id = p_appointment_id for update;
  if not found or v_apt.patient_id not in
       (select id from public.patients where user_id = auth.uid()) then
    raise exception 'consulta não encontrada';
  end if;
  if v_apt.status <> 'waiting' then raise exception 'busca já encerrada ou consulta iniciada'; end if;
  update public.consultation_offers
     set status = 'cancelled', responded_at = now()
   where appointment_id = p_appointment_id and status = 'pending';
  update public.appointments
     set status = 'cancelled', end_reason = 'cancelled_by_patient',
         cancel_reason = 'cancelada pelo paciente'
   where id = p_appointment_id;
  perform public.log_dispatch_event(p_appointment_id, null, 'cancelled', '{}'::jsonb);
end;
$$;
revoke all on function public.cancel_urgent_search(uuid) from public, anon;
grant execute on function public.cancel_urgent_search(uuid) to authenticated;

-- Cancelamento genérico do paciente também fecha oferta/auditoria.
create or replace function public.patient_cancel_appointment(p_appointment_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_apt public.appointments%rowtype;
begin
  select * into v_apt from public.appointments
   where id = p_appointment_id for update;
  if not found or v_apt.status not in ('scheduled','waiting')
     or v_apt.patient_id not in (select id from public.patients where user_id = auth.uid()) then
    raise exception 'consulta não encontrada ou já iniciada';
  end if;
  update public.consultation_offers
     set status = 'cancelled', responded_at = now()
   where appointment_id = p_appointment_id and status = 'pending';
  update public.appointments
     set status = 'cancelled', cancel_reason = 'cancelada pelo paciente',
         end_reason = coalesce(end_reason, 'cancelled_by_patient')
   where id = p_appointment_id;
  if v_apt.kind = 'urgent' then
    perform public.log_dispatch_event(p_appointment_id, null, 'cancelled', '{}'::jsonb);
  end if;
end;
$$;
revoke all on function public.patient_cancel_appointment(uuid) from public, anon;
grant execute on function public.patient_cancel_appointment(uuid) to authenticated;

-- 13) Finalizar: libera o plantonista e varre a fila de espera.
create or replace function public.finish_consultation(p_appointment_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_apt public.appointments%rowtype;
begin
  select * into v_apt from public.appointments
   where id = p_appointment_id for update;
  if not found or v_apt.status <> 'in_progress'
     or v_apt.professional_id not in
          (select id from public.professionals where user_id = auth.uid()) then
    raise exception 'consulta não encontrada ou não está em atendimento com você';
  end if;
  update public.appointments set status = 'completed' where id = p_appointment_id;
  update public.doctor_shifts
     set is_busy = false, last_heartbeat = now(), updated_at = now()
   where professional_id = v_apt.professional_id;
  update public.professionals pr set online = ds.is_on_call
    from public.doctor_shifts ds
   where ds.professional_id = pr.id and pr.id = v_apt.professional_id;
  perform public.log_dispatch_event(p_appointment_id, null, 'completed', '{}'::jsonb);
  perform public.dispatch_waiting_searches();
end;
$$;
revoke all on function public.finish_consultation(uuid) from public, anon;
grant execute on function public.finish_consultation(uuid) to authenticated;

-- Conferência
select proname from pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('set_doctor_shift','doctor_heartbeat','request_urgent_consultation',
                  'get_my_offer','accept_offer','reject_offer','get_urgent_status',
                  'cancel_urgent_search','finish_consultation','sweep_dispatch')
order by proname;
