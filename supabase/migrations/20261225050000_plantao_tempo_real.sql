-- Connect Med — CORRETIVA do plantão em tempo real (consulta agora não
-- abria a janela para o médico online).
-- Causas tratadas aqui (o front foi corrigido junto: plantão global em
-- todas as telas, heartbeat 10s, polling 1s + Realtime):
--   1) is_busy travado em true (consulta encerrada fora do fluxo) tirava
--      o médico da fila para sempre -> reconcilia com appointments.
--   2) professionals.online velho mostrava "online" para o paciente sem
--      o médico estar elegível -> RPC online_professional_ids verdadeira.
--   3) consultation_offers fora da publicação Realtime -> o alerta só
--      chegava por polling; agora postgres_changes dispara na hora.
-- Idempotente, sem apagar dados. Rodar inteira no SQL Editor conect-med.

-- 1) Sweeper reconcilia "ocupado" travado e sincroniza online nos 2 sentidos.
create or replace function public.sweep_dispatch()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_appointment_id uuid;
  v_offer public.consultation_offers%rowtype;
  v_misses integer;
begin
  -- Ocupado sem consulta em andamento é resíduo: libera o plantonista.
  update public.doctor_shifts ds set is_busy = false, updated_at = now()
   where ds.is_busy
     and not exists (select 1 from public.appointments ap
                      where ap.professional_id = ds.professional_id
                        and ap.status = 'in_progress');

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

  -- Vitrine "online" = elegível de verdade (plantão, livre, heartbeat fresco).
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

-- 2) Heartbeat reconcilia is_busy com a realidade a cada batida (10s).
create or replace function public.doctor_heartbeat()
returns table (is_on_call boolean, is_busy boolean, consecutive_misses integer, server_now timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_professional_id uuid;
begin
  select id into v_professional_id from public.professionals
   where user_id = auth.uid() and approved and status = 'approved';
  if v_professional_id is null then raise exception 'profissional não encontrado'; end if;
  insert into public.doctor_shifts (professional_id, last_heartbeat, is_busy)
  values (v_professional_id, now(),
          exists (select 1 from public.appointments ap
                   where ap.professional_id = v_professional_id
                     and ap.status = 'in_progress'))
  on conflict (professional_id) do update
    set last_heartbeat = now(), updated_at = now(),
        is_busy = exists (select 1 from public.appointments ap
                           where ap.professional_id = v_professional_id
                             and ap.status = 'in_progress');
  update public.professionals pr set online = ds.is_on_call and not ds.is_busy
    from public.doctor_shifts ds
   where ds.professional_id = pr.id and pr.id = v_professional_id;
  return query select ds.is_on_call, ds.is_busy, ds.consecutive_misses, now()
    from public.doctor_shifts ds where ds.professional_id = v_professional_id;
end;
$$;
revoke all on function public.doctor_heartbeat() from public, anon;
grant execute on function public.doctor_heartbeat() to authenticated;

-- 3) Ligar o plantão também destrava is_busy residual.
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
  elsif v_offer.id is not null then
    perform public.dispatch_next_doctor(v_offer.appointment_id);
  end if;

  return query select ds.is_on_call, ds.is_busy, ds.consecutive_misses, now()
    from public.doctor_shifts ds where ds.professional_id = v_professional_id;
end;
$$;
revoke all on function public.set_doctor_shift(boolean) from public, anon;
grant execute on function public.set_doctor_shift(boolean) to authenticated;

-- 4) Oferta atual só se a consulta segue aguardando, paga/liberada e viva.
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
     and o.expires_at > now()
     and ap.status = 'waiting' and ap.payment_status in ('paid','waived')
   limit 1;
end;
$$;
revoke all on function public.get_my_offer() from public, anon;
grant execute on function public.get_my_offer() to authenticated;

-- 5) Quem está online de verdade (só IDs já públicos; sem PII).
create or replace function public.online_professional_ids()
returns table (professional_id uuid)
language sql stable security definer set search_path = public as $$
  select ds.professional_id
    from public.doctor_shifts ds
    join public.professionals pr on pr.id = ds.professional_id
   where ds.is_on_call and not ds.is_busy
     and ds.last_heartbeat > now() - interval '90 seconds'
     and pr.approved and pr.status = 'approved'
     and not exists (select 1 from public.appointments ap
                      where ap.professional_id = ds.professional_id
                        and ap.status = 'in_progress');
$$;
revoke all on function public.online_professional_ids() from public;
grant execute on function public.online_professional_ids() to anon, authenticated;

-- 6) Realtime na oferta: o navegador do médico é avisado na hora.
do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime'
                    and schemaname = 'public'
                    and tablename = 'consultation_offers') then
    alter publication supabase_realtime add table public.consultation_offers;
  end if;
end $$;

-- Conferência final
select proname from pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('doctor_heartbeat','get_my_offer','online_professional_ids',
                  'set_doctor_shift','sweep_dispatch')
order by proname;
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime' and schemaname = 'public'
   and tablename = 'consultation_offers';
