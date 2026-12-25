-- Connect Med — único profissional elegível: notificação persistente.
-- Regra (Sudo, 2026-12-25): se só houver UM profissional elegível para a
-- consulta agora, a oferta/modal fica aberta até o paciente cancelar,
-- o médico aceitar ou recusar explicitamente. Nesse caso não há timeout
-- de 25s da oferta, nem espera global de 5min, nem miss/auto-pausa.
-- Com 2+ elegíveis, a fila sequencial continua igual (25s por médico,
-- 300s global, 3 misses pausa). A condição é dinâmica e reconciliada a
-- cada sweep (polling de 1s do médico/paciente):
--   * outro elegível entra -> oferta persistente vira oferta normal de
--     25s (se o médico atual segue elegível) ou é redistribuída (se ele
--     saiu/ficou ocupado), e a espera global volta a 300s;
--   * os outros saem/recusam e sobra só o médico da oferta -> a oferta
--     vira persistente antes de expirar, sem contar miss.
-- Recusa explícita sempre encerra a oferta daquele médico (ele não é
-- chamado de novo para a mesma consulta); sem outro elegível, a busca
-- do paciente continua aberta até ele cancelar ou outro profissional
-- entrar de plantão. Desligar o plantão com oferta persistente apenas
-- esconde o modal; ao religar, a mesma notificação volta.
-- Idempotente, sem apagar dados. Rodar inteira no SQL Editor conect-med.

alter table public.appointments
  add column if not exists search_persistent boolean not null default false;
alter table public.consultation_offers
  add column if not exists is_persistent boolean not null default false;
alter table public.consultation_offers alter column expires_at drop not null;
do $$ begin
  alter table public.consultation_offers
    add constraint consultation_offers_persistent_expiry_check
    check (is_persistent = (expires_at is null));
exception when duplicate_object then null; end $$;

-- Candidatos elegíveis agora (mesma regra do dispatcher), longest-idle
-- primeiro. p_exclude_professional_id serve para contar "os outros".
create or replace function public.dispatch_candidate_ids(
  p_appointment_id uuid, p_specialty_id text,
  p_exclude_professional_id uuid default null
) returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(c.professional_id order by c.idle_since), '{}'::uuid[])
    from (
      select ds.professional_id,
             coalesce(ds.last_offer_at, ds.on_call_since,
                      '1970-01-01'::timestamptz) as idle_since
        from public.doctor_shifts ds
        join public.professionals pr on pr.id = ds.professional_id
       where ds.is_on_call and not ds.is_busy
         and ds.last_heartbeat > now() - interval '90 seconds'
         and pr.approved and pr.status = 'approved'
         and (pr.specialty_id = p_specialty_id
              or p_specialty_id = any(coalesce(pr.specialty_ids, '{}')))
         and (p_exclude_professional_id is null
              or ds.professional_id <> p_exclude_professional_id)
         and not exists (select 1 from public.consultation_offers o
                          where o.appointment_id = p_appointment_id
                            and o.professional_id = ds.professional_id)
         and not exists (select 1 from public.consultation_offers o
                          where o.professional_id = ds.professional_id
                            and o.status = 'pending')
         and not exists (select 1 from public.appointments ap
                          where ap.professional_id = ds.professional_id
                            and ap.status = 'in_progress')
    ) c;
$$;
revoke all on function public.dispatch_candidate_ids(uuid, text, uuid)
  from public, anon, authenticated;

-- O médico da oferta segue elegível para mantê-la ao virar oferta normal?
create or replace function public.dispatch_offer_doctor_is_eligible(
  p_professional_id uuid, p_specialty_id text
) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.doctor_shifts ds
      join public.professionals pr on pr.id = ds.professional_id
     where ds.professional_id = p_professional_id
       and ds.is_on_call and not ds.is_busy
       and ds.last_heartbeat > now() - interval '90 seconds'
       and pr.approved and pr.status = 'approved'
       and (pr.specialty_id = p_specialty_id
            or p_specialty_id = any(coalesce(pr.specialty_ids, '{}')))
       and not exists (select 1 from public.appointments ap
                        where ap.professional_id = ds.professional_id
                          and ap.status = 'in_progress')
  );
$$;
revoke all on function public.dispatch_offer_doctor_is_eligible(uuid, text)
  from public, anon, authenticated;

-- Dispatcher: 1 elegível = oferta persistente sem expiração; 2+ = fila
-- sequencial de 25s/300s como antes.
create or replace function public.dispatch_next_doctor(p_appointment_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_apt public.appointments%rowtype;
  v_candidates uuid[];
  v_count integer;
  v_persistent boolean;
  v_approved_count integer;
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
  if exists (select 1 from public.consultation_offers
              where appointment_id = p_appointment_id and status = 'pending') then
    return null;
  end if;

  select coalesce(array_agg(c.professional_id order by c.idle_since), '{}'::uuid[])
    into v_candidates
    from (
      select ds.professional_id,
             coalesce(ds.last_offer_at, ds.on_call_since,
                      '1970-01-01'::timestamptz) as idle_since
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
                          where o.professional_id = ds.professional_id
                            and o.status = 'pending')
         and not exists (select 1 from public.appointments ap
                          where ap.professional_id = ds.professional_id
                            and ap.status = 'in_progress')
       order by idle_since asc
       for update of ds skip locked
    ) c;
  v_count := coalesce(cardinality(v_candidates), 0);
  v_persistent := v_count = 1;

  if v_count = 0 then
    -- Ninguém elegível agora: se só existe um profissional aprovado da
    -- especialidade (ocupado/fora de plantão) ou a busca já era
    -- persistente (ex.: o único recusou), ela fica aberta até o
    -- paciente cancelar ou alguém entrar. Senão vale o timeout global.
    select count(*) into v_approved_count
      from public.professionals pr
     where pr.approved and pr.status = 'approved'
       and (pr.specialty_id = v_apt.specialty_id
            or v_apt.specialty_id = any(coalesce(pr.specialty_ids, '{}')))
       and not exists (select 1 from public.consultation_offers o
                        where o.appointment_id = p_appointment_id
                          and o.professional_id = pr.id
                          and o.status in ('rejected','expired','accepted'));
    if v_apt.search_persistent or v_approved_count = 1 then
      update public.appointments
         set search_persistent = true, search_expires_at = null
       where id = p_appointment_id;
      return null;
    end if;
  end if;

  if v_persistent then
    update public.appointments
       set search_persistent = true, search_expires_at = null
     where id = p_appointment_id returning * into v_apt;
  else
    -- Fila com 2+ (ou ninguém, com vários aprovados): janela global.
    -- Pagamento confirmado pode não ter aberto a janela; busca que era
    -- persistente e ganhou concorrência ganha 300s novos.
    if v_apt.search_expires_at is null or v_apt.search_persistent then
      update public.appointments
         set search_persistent = false,
             search_expires_at = now() + interval '300 seconds'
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
    if v_count = 0 then return null; end if;
  end if;

  v_professional_id := v_candidates[1];
  select count(*) + 1 into v_attempt from public.consultation_offers
   where appointment_id = p_appointment_id;
  v_expires := case when v_persistent then null
                    else least(now() + interval '25 seconds', v_apt.search_expires_at) end;
  begin
    insert into public.consultation_offers
      (appointment_id, professional_id, attempt_number, expires_at, is_persistent)
    values (p_appointment_id, v_professional_id, v_attempt, v_expires, v_persistent)
    returning id into v_offer_id;
  exception when unique_violation then
    return null; -- corrida perdida: próximo ciclo reavalia
  end;
  update public.doctor_shifts
     set last_offer_at = now(), updated_at = now()
   where professional_id = v_professional_id;
  perform public.log_dispatch_event(p_appointment_id, v_offer_id, 'offered',
    jsonb_build_object('attempt', v_attempt, 'persistent', v_persistent,
                       'eligible_count', v_count));
  return v_offer_id;
end;
$$;
revoke all on function public.dispatch_next_doctor(uuid) from public, anon, authenticated;

-- Sweeper: reconcilia persistente <-> normal conforme a concorrência,
-- expira só oferta normal vencida (miss/auto-pausa) e despacha a fila.
create or replace function public.sweep_dispatch()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_appointment_id uuid;
  v_offer public.consultation_offers%rowtype;
  v_apt public.appointments%rowtype;
  v_other_count integer;
  v_misses integer;
begin
  update public.doctor_shifts ds set is_busy = false, updated_at = now()
   where ds.is_busy
     and not exists (select 1 from public.appointments ap
                      where ap.professional_id = ds.professional_id
                        and ap.status = 'in_progress');

  -- Reconciliação dinâmica da oferta pendente.
  for v_appointment_id in
    select distinct o.appointment_id
      from public.consultation_offers o
      join public.appointments ap on ap.id = o.appointment_id
     where o.status = 'pending' and ap.kind = 'urgent'
       and ap.status = 'waiting' and ap.payment_status in ('paid','waived')
     order by o.appointment_id
  loop
    select * into v_apt from public.appointments
     where id = v_appointment_id for update;
    select * into v_offer from public.consultation_offers
     where appointment_id = v_appointment_id and status = 'pending'
     for update skip locked;
    if v_offer.id is null then continue; end if;
    v_other_count := coalesce(cardinality(public.dispatch_candidate_ids(
      v_appointment_id, v_apt.specialty_id, v_offer.professional_id)), 0);
    if v_other_count = 0 then
      -- Só o médico da oferta pode atender: ela não expira mais.
      if not v_offer.is_persistent or v_offer.expires_at is not null
         or not v_apt.search_persistent or v_apt.search_expires_at is not null then
        update public.consultation_offers
           set is_persistent = true, expires_at = null where id = v_offer.id;
        update public.appointments
           set search_persistent = true, search_expires_at = null
         where id = v_appointment_id;
        perform public.log_dispatch_event(v_appointment_id, v_offer.id, 'offered',
          jsonb_build_object('attempt', v_offer.attempt_number,
                             'persistent', true, 'eligible_count', 1));
      end if;
    elsif v_offer.is_persistent then
      -- Outro elegível entrou: volta a fila normal.
      if public.dispatch_offer_doctor_is_eligible(
           v_offer.professional_id, v_apt.specialty_id) then
        update public.consultation_offers
           set is_persistent = false, expires_at = now() + interval '25 seconds'
         where id = v_offer.id;
        update public.appointments
           set search_persistent = false,
               search_expires_at = now() + interval '300 seconds'
         where id = v_appointment_id;
        perform public.log_dispatch_event(v_appointment_id, v_offer.id, 'offered',
          jsonb_build_object('attempt', v_offer.attempt_number,
                             'persistent', false,
                             'eligible_count', v_other_count + 1));
      else
        update public.consultation_offers
           set status = 'cancelled', responded_at = now() where id = v_offer.id;
        update public.appointments
           set search_persistent = false,
               search_expires_at = now() + interval '300 seconds'
         where id = v_appointment_id;
        perform public.log_dispatch_event(v_appointment_id, v_offer.id, 'cancelled',
          jsonb_build_object('reason', 'persistent_reassigned'));
      end if;
    end if;
  end loop;

  -- Ofertas normais vencidas: expira, conta miss, auto-pausa e redistribui.
  -- Persistente (expires_at null) nunca entra aqui: sem miss/auto-pausa.
  for v_appointment_id in
    select distinct appointment_id from public.consultation_offers
     where status = 'pending' and not is_persistent
       and expires_at is not null and expires_at <= now()
     order by appointment_id
  loop
    perform 1 from public.appointments where id = v_appointment_id for update;
    for v_offer in
      select * from public.consultation_offers
       where appointment_id = v_appointment_id and status = 'pending'
         and not is_persistent
         and expires_at is not null and expires_at <= now()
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

  perform public.dispatch_waiting_searches();

  update public.professionals pr set online = false
    from public.doctor_shifts ds
   where ds.professional_id = pr.id and pr.online
     and (not ds.is_on_call or ds.is_busy
          or ds.last_heartbeat is null
          or ds.last_heartbeat <= now() - interval '90 seconds');
  update public.professionals pr set online = true
    from public.doctor_shifts ds
   where ds.professional_id = pr.id and not pr.online
     and ds.is_on_call and not ds.is_busy
     and ds.last_heartbeat > now() - interval '90 seconds'
     and pr.approved and pr.status = 'approved';
end;
$$;
revoke all on function public.sweep_dispatch() from public, anon;
grant execute on function public.sweep_dispatch() to authenticated;

-- Plantão: desligar cancela oferta normal e redistribui; oferta
-- persistente fica guardada (modal some) e volta ao religar. Ligar pode
-- criar concorrência para uma persistente alheia: o polling de 1s
-- (get_my_offer/get_urgent_status -> sweep) reconcilia em seguida.
create or replace function public.set_doctor_shift(p_active boolean)
returns table (is_on_call boolean, is_busy boolean, consecutive_misses integer, server_now timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_professional_id uuid;
  v_offer public.consultation_offers%rowtype;
  v_busy boolean;
begin
  select id into v_professional_id from public.professionals
   where user_id = auth.uid() and approved and status = 'approved';
  if v_professional_id is null then raise exception 'somente profissional aprovado pode entrar de plantão'; end if;
  v_busy := exists (select 1 from public.appointments ap
                     where ap.professional_id = v_professional_id
                       and ap.status = 'in_progress');

  if not p_active then
    select * into v_offer from public.consultation_offers
     where professional_id = v_professional_id and status = 'pending';
    if found and not v_offer.is_persistent then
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
  values (v_professional_id, p_active, v_busy,
          case when p_active then now() end, now(), 0)
  on conflict (professional_id) do update
    set is_on_call = p_active,
        is_busy = v_busy,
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
  elsif v_offer.id is not null and not v_offer.is_persistent then
    perform public.dispatch_next_doctor(v_offer.appointment_id);
  end if;

  return query select ds.is_on_call, ds.is_busy, ds.consecutive_misses, now()
    from public.doctor_shifts ds where ds.professional_id = v_professional_id;
end;
$$;
revoke all on function public.set_doctor_shift(boolean) from public, anon;
grant execute on function public.set_doctor_shift(boolean) to authenticated;

-- Oferta atual: persistente volta com expires_at null + is_persistent.
-- Plantão desligado esconde a oferta (persistente volta ao religar).
drop function if exists public.get_my_offer();
create function public.get_my_offer()
returns table (
  offer_id uuid, appointment_id uuid, specialty_id text,
  complaint_summary text, attempt_number integer,
  expires_at timestamptz, is_persistent boolean, server_now timestamptz
) language plpgsql security definer set search_path = public as $$
begin
  perform public.sweep_dispatch();
  return query
  select o.id, o.appointment_id, ap.specialty_id,
         left(regexp_replace(coalesce(ap.reason, ''), '[0-9]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9]{2}|[0-9]{10,13}|[^[:space:]]+@[^[:space:]]+', '[removido]', 'g'), 120),
         o.attempt_number, o.expires_at, o.is_persistent, now()
    from public.consultation_offers o
    join public.appointments ap on ap.id = o.appointment_id
    join public.professionals pr on pr.id = o.professional_id
    join public.doctor_shifts ds on ds.professional_id = o.professional_id
   where pr.user_id = auth.uid() and o.status = 'pending'
     and ds.is_on_call
     and (o.expires_at is null or o.expires_at > now())
     and ap.status = 'waiting' and ap.payment_status in ('paid','waived')
   limit 1;
end;
$$;
revoke all on function public.get_my_offer() from public, anon;
grant execute on function public.get_my_offer() to authenticated;

-- Aceitar: persistente não expira; plantão precisa estar ligado.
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
  if v_offer.status <> 'pending'
     or (v_offer.expires_at is not null and v_offer.expires_at <= now())
     or v_apt.status <> 'waiting'
     or v_apt.payment_status not in ('paid','waived')
     or not exists (select 1 from public.doctor_shifts ds
                     where ds.professional_id = v_offer.professional_id
                       and ds.is_on_call) then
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
    jsonb_build_object('attempt', v_offer.attempt_number,
                       'persistent', v_offer.is_persistent));
  return v_appointment_id;
end;
$$;
revoke all on function public.accept_offer(uuid) from public, anon;
grant execute on function public.accept_offer(uuid) to authenticated;

-- Recusar explicitamente encerra a oferta deste médico (inclusive a
-- persistente) e redistribui; sem outro elegível, a busca persistente
-- do paciente continua aberta até ele cancelar ou outro entrar.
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
    jsonb_build_object('attempt', v_offer.attempt_number, 'reason', p_reason,
                       'persistent', v_offer.is_persistent));
  perform public.dispatch_next_doctor(v_appointment_id);
end;
$$;
revoke all on function public.reject_offer(uuid, text) from public, anon;
grant execute on function public.reject_offer(uuid, text) to authenticated;

-- Paciente acompanha: sabe se a busca é persistente e se há oferta
-- persistente ativa (notificação aberta com o único profissional).
drop function if exists public.get_urgent_status(uuid);
create function public.get_urgent_status(p_appointment_id uuid)
returns table (
  status text, payment_status text, end_reason text,
  professional_name text, attempts integer,
  search_expires_at timestamptz, search_persistent boolean,
  active_offer_persistent boolean, server_now timestamptz
) language plpgsql security definer set search_path = public as $$
begin
  perform public.sweep_dispatch();
  return query
  select ap.status::text, ap.payment_status, ap.end_reason,
         case when ap.status in ('in_progress','completed') then u.name end,
         (select count(*)::integer from public.consultation_offers o
           where o.appointment_id = ap.id),
         ap.search_expires_at, ap.search_persistent,
         exists (select 1 from public.consultation_offers o
                  where o.appointment_id = ap.id and o.status = 'pending'
                    and o.is_persistent),
         now()
    from public.appointments ap
    join public.patients pa on pa.id = ap.patient_id
    left join public.professionals pr on pr.id = ap.professional_id
    left join public.users u on u.id = pr.user_id
   where ap.id = p_appointment_id and pa.user_id = auth.uid();
end;
$$;
revoke all on function public.get_urgent_status(uuid) from public, anon;
grant execute on function public.get_urgent_status(uuid) to authenticated;

-- Conferência final: colunas novas + funções recriadas.
select column_name from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'appointments' and column_name = 'search_persistent')
     or (table_name = 'consultation_offers' and column_name = 'is_persistent'))
 order by column_name;
select proname from pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('accept_offer','dispatch_candidate_ids',
                  'dispatch_next_doctor','get_my_offer','get_urgent_status',
                  'reject_offer','set_doctor_shift','sweep_dispatch')
order by proname;
