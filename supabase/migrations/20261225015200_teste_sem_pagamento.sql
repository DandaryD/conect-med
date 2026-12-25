-- Connect Med — exceção de teste sem pagamento para UM perfil.
-- Somente o paciente sudosuddry@gmail.com (conferido no banco pelo
-- auth.uid(), nunca por dado enviado pelo cliente) cria consulta com
-- payment_status='waived', valor zero e sem linha de pagamento.
-- Qualquer outro perfil continua 'pending' até o pagamento confirmado.
-- Migration aditiva/idempotente; não cobra ninguém.

-- 1) Novo estado de pagamento da consulta: liberada para teste.
alter table public.appointments
  drop constraint if exists appointments_payment_status_check;
alter table public.appointments
  add constraint appointments_payment_status_check
  check (payment_status in ('pending','paid','failed','refunded','waived'));

-- 2) Consultas de teste já criadas por esse perfil e ainda aguardando
--    pagamento também são liberadas (sem apagar consultas de ninguém).
update public.appointments ap
   set payment_status = 'waived', amount_cents = 0, expires_at = null
 where ap.payment_status = 'pending'
   and ap.status in ('scheduled','waiting')
   and ap.patient_id in (
     select p.id from public.patients p
     join public.users u on u.id = p.user_id
     where lower(trim(u.email)) = 'sudosuddry@gmail.com'
   );
-- Pagamento pendente dessas consultas de teste não representa cobrança:
-- remove só a linha pendente ligada a consulta já liberada desse perfil.
delete from public.payments pay
 using public.appointments ap, public.patients p, public.users u
 where pay.appointment_id = ap.id
   and pay.status = 'pending'
   and ap.payment_status = 'waived'
   and p.id = ap.patient_id
   and u.id = p.user_id
   and lower(trim(u.email)) = 'sudosuddry@gmail.com';

-- 3) Horário liberado para teste também ocupa a grade.
create or replace function public.professional_slots(p_professional_id uuid, p_date date)
returns table (slot text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_weekday smallint := extract(dow from p_date)::smallint;
  v_has_availability boolean;
begin
  if not exists (select 1 from public.professionals
                  where id = p_professional_id and approved and status = 'approved') then
    return;
  end if;
  select exists (select 1 from public.availability
                  where professional_id = p_professional_id and weekday = v_weekday)
    into v_has_availability;
  return query
  with grid as (
    select (time '08:00' + (i * interval '30 minutes')) as t
      from generate_series(0, 23) as i
     where not v_has_availability
    union
    select a.starts_at + (i * interval '30 minutes')
      from public.availability a
      cross join generate_series(0, 47) as i
     where v_has_availability and a.professional_id = p_professional_id
       and a.weekday = v_weekday
       and a.starts_at + (i * interval '30 minutes') < a.ends_at
  )
  select to_char(g.t, 'HH24:MI')
    from grid g
   where (p_date + g.t) at time zone 'America/Sao_Paulo' > now()
     and not exists (
       select 1 from public.appointments ap
        where ap.professional_id = p_professional_id
          and ap.status <> 'cancelled'
          and ap.starts_at = (p_date + g.t) at time zone 'America/Sao_Paulo'
          and (ap.payment_status in ('paid','waived') or ap.expires_at is null or ap.expires_at > now()))
   order by 1;
end;
$$;
revoke all on function public.professional_slots(uuid, date) from public;
grant execute on function public.professional_slots(uuid, date) to anon, authenticated;

-- 4) Criação da consulta: a exceção é decidida aqui, pelo e-mail do
--    usuário autenticado gravado em public.users. O cliente não envia
--    nenhum sinal de gratuidade.
create or replace function public.create_booking(
  p_professional_id uuid, p_specialty_id text, p_starts_at timestamptz,
  p_kind text, p_reason text, p_method text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_patient_id uuid;
  v_amount integer;
  v_appointment_id uuid;
  v_waived boolean := false;
begin
  if public.current_role() <> 'patient' then raise exception 'somente paciente pode marcar consulta'; end if;
  if p_kind not in ('scheduled','urgent') then raise exception 'tipo inválido'; end if;
  if coalesce(p_method,'pix') not in ('pix','card') then raise exception 'forma de pagamento inválida'; end if;
  select id into v_patient_id from public.patients where user_id = auth.uid() and status = 'active';
  if v_patient_id is null then raise exception 'cadastro de paciente não encontrado'; end if;

  -- Única exceção de teste, amarrada ao perfil autenticado.
  select lower(trim(email)) = 'sudosuddry@gmail.com' into v_waived
    from public.users where id = auth.uid();
  v_waived := coalesce(v_waived, false);

  select greatest(coalesce(nullif(pr.price_cents,0), s.price_cents), 0) into v_amount
    from public.professionals pr
    join public.specialties s on s.id = p_specialty_id and s.active
   where pr.id = p_professional_id and pr.approved and pr.status = 'approved'
     and (pr.specialty_id = p_specialty_id or p_specialty_id = any(coalesce(pr.specialty_ids, '{}')));
  if v_amount is null then raise exception 'profissional indisponível nesta especialidade'; end if;
  if p_kind = 'urgent' and not exists (
    select 1 from public.professionals where id = p_professional_id and online) then
    raise exception 'profissional não está online agora';
  end if;
  if p_kind = 'scheduled' and p_starts_at <= now() then raise exception 'horário já passou'; end if;

  -- Libera reservas vencidas sem pagamento antes de checar conflito.
  update public.appointments set status = 'cancelled', cancel_reason = 'pagamento não concluído'
   where professional_id = p_professional_id and payment_status = 'pending'
     and expires_at is not null and expires_at <= now() and status <> 'cancelled';

  insert into public.appointments (
    patient_id, professional_id, specialty_id, starts_at, status, kind,
    reason, duration_minutes, payment_status, amount_cents, expires_at)
  values (
    v_patient_id, p_professional_id, p_specialty_id,
    case when p_kind = 'urgent' then now() else p_starts_at end,
    case when p_kind = 'urgent' then 'waiting'::public.appointment_status
         else 'scheduled'::public.appointment_status end,
    p_kind, nullif(trim(coalesce(p_reason,'')), ''), 30,
    case when v_waived then 'waived' else 'pending' end,
    case when v_waived then 0 else v_amount end,
    case when v_waived then null else now() + interval '30 minutes' end)
  returning id into v_appointment_id;

  -- Teste liberado não gera pagamento; os demais seguem pendentes até o
  -- webhook do gateway confirmar.
  if not v_waived then
    insert into public.payments (appointment_id, amount_cents, method, status, provider)
    values (v_appointment_id, greatest(v_amount, 1), coalesce(p_method,'pix'), 'pending', 'mercado_pago');
  end if;
  return v_appointment_id;
exception when unique_violation then
  raise exception 'horário acabou de ser reservado, escolha outro';
end;
$$;
revoke all on function public.create_booking(uuid, text, timestamptz, text, text, text) from public, anon;
grant execute on function public.create_booking(uuid, text, timestamptz, text, text, text) to authenticated;

-- 5) Médico aceita consulta agora paga OU liberada para o teste acima.
create or replace function public.professional_respond_urgent(p_appointment_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.appointments ap
     set status = case when p_accept then 'in_progress'::public.appointment_status
                       else 'cancelled'::public.appointment_status end,
         accepted_at = case when p_accept then now() else accepted_at end,
         cancel_reason = case when p_accept then cancel_reason else 'recusada pelo profissional' end
   where ap.id = p_appointment_id and ap.kind = 'urgent' and ap.status = 'waiting'
     and ap.payment_status in ('paid','waived')
     and ap.professional_id in (select id from public.professionals where user_id = auth.uid());
  if not found then raise exception 'consulta não encontrada, já respondida ou pagamento não confirmado'; end if;
end;
$$;
revoke all on function public.professional_respond_urgent(uuid, boolean) from public, anon;
grant execute on function public.professional_respond_urgent(uuid, boolean) to authenticated;

-- Conferência: consultas liberadas desse perfil (pode voltar 0 linhas se
-- ele ainda não tiver consulta pendente; a exceção vale nas próximas).
select ap.id, ap.kind, ap.status, ap.payment_status, ap.amount_cents
  from public.appointments ap
  join public.patients p on p.id = ap.patient_id
  join public.users u on u.id = p.user_id
 where lower(trim(u.email)) = 'sudosuddry@gmail.com'
   and ap.payment_status = 'waived';
