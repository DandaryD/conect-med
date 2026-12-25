-- Connect Med — troca a isenção silenciosa para lucasdpaulaferreira@gmail.com
-- e exclui sudosuddry@gmail.com somente se não houver histórico clínico.
-- Se a nova conta paciente não existir/estiver inativa, nada é alterado.
-- Se a conta antiga tiver consultas/prescrições, ela é preservada e o
-- resultado final mostra o bloqueio (exclusão forçada apagaria histórico).
do $$
begin
  if not exists (
    select 1 from public.users u
    join public.patients p on p.user_id = u.id
    where lower(trim(u.email)) = 'lucasdpaulaferreira@gmail.com'
      and u.role = 'patient' and u.status = 'active' and p.status = 'active'
  ) then
    raise exception 'conta paciente ativa lucasdpaulaferreira@gmail.com não encontrada; isenção não alterada e sudosuddry não excluído';
  end if;
end $$;

create or replace function public.create_booking(
  p_professional_id uuid, p_specialty_id text, p_starts_at timestamptz,
  p_kind text, p_reason text, p_method text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_patient_id uuid; v_amount integer; v_appointment_id uuid; v_waived boolean := false;
begin
  if public.current_role() <> 'patient' then raise exception 'somente paciente pode marcar consulta'; end if;
  if p_kind not in ('scheduled','urgent') then raise exception 'tipo inválido'; end if;
  if coalesce(p_method,'pix') not in ('pix','card') then raise exception 'forma de pagamento inválida'; end if;
  select id into v_patient_id from public.patients where user_id = auth.uid() and status = 'active';
  if v_patient_id is null then raise exception 'cadastro de paciente não encontrado'; end if;
  select lower(trim(email)) = 'lucasdpaulaferreira@gmail.com' into v_waived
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

create or replace function public.request_urgent_consultation(
  p_specialty_id text, p_reason text, p_method text
) returns table (appointment_id uuid, payment_status text, amount_cents integer)
language plpgsql security definer set search_path = public as $$
declare
  v_patient_id uuid; v_amount integer; v_waived boolean := false; v_id uuid;
begin
  if public.current_role() <> 'patient' then raise exception 'somente paciente pode pedir consulta agora'; end if;
  if coalesce(p_method, 'pix') not in ('pix','card') then raise exception 'forma de pagamento inválida'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'descreva o que você está sentindo'; end if;
  select pa.id into v_patient_id from public.patients pa
   where pa.user_id = auth.uid() and pa.status = 'active';
  if v_patient_id is null then raise exception 'cadastro de paciente não encontrado'; end if;
  select sp.price_cents into v_amount from public.specialties sp
   where sp.id = p_specialty_id and sp.active;
  if v_amount is null then raise exception 'especialidade indisponível'; end if;
  select lower(trim(us.email)) = 'lucasdpaulaferreira@gmail.com' into v_waived
    from public.users us where us.id = auth.uid();
  v_waived := coalesce(v_waived, false);
  perform public.sweep_dispatch();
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
  if v_waived then perform public.dispatch_next_doctor(v_id); end if;
  return query select v_id,
    case when v_waived then 'waived' else 'pending' end,
    case when v_waived then 0 else v_amount end;
end;
$$;
revoke all on function public.request_urgent_consultation(text, text, text) from public, anon;
grant execute on function public.request_urgent_consultation(text, text, text) to authenticated;

-- Consultas pendentes já criadas pela nova conta são liberadas, como no
-- processo anterior; pagamentos pendentes delas são removidos.
update public.appointments ap
   set payment_status = 'waived', amount_cents = 0, expires_at = null
  from public.patients p join public.users u on u.id = p.user_id
 where ap.patient_id = p.id
   and lower(trim(u.email)) = 'lucasdpaulaferreira@gmail.com'
   and ap.payment_status = 'pending'
   and ap.status in ('waiting','scheduled');
delete from public.payments pay
 using public.appointments ap
  join public.patients p on p.id = ap.patient_id
  join public.users u on u.id = p.user_id
 where pay.appointment_id = ap.id
   and lower(trim(u.email)) = 'lucasdpaulaferreira@gmail.com'
   and ap.payment_status = 'waived' and pay.status = 'pending';

-- Exclusão da conta antiga apenas sem histórico. Com histórico, preserva
-- prontuário/prescrições/financeiro e apenas registra aviso.
do $$
declare
  v_user uuid; v_patient uuid; v_appts int := 0; v_prescriptions int := 0;
begin
  select u.id, p.id into v_user, v_patient
    from public.users u left join public.patients p on p.user_id = u.id
   where lower(trim(u.email)) = 'sudosuddry@gmail.com';
  if v_user is null then
    raise notice 'sudosuddry@gmail.com já não existe';
    return;
  end if;
  if v_patient is not null then
    select count(*) into v_appts from public.appointments where patient_id = v_patient;
    select count(*) into v_prescriptions from public.prescriptions where patient_id = v_patient;
  end if;
  if v_appts > 0 or v_prescriptions > 0 then
    raise notice 'exclusão de sudosuddry@gmail.com bloqueada por histórico: % consulta(s), % prescrição(ões)', v_appts, v_prescriptions;
    return;
  end if;
  delete from public.support_messages where author_id = v_user;
  delete from public.support_tickets where requester_id = v_user;
  update public.support_tickets set assignee_id = null where assignee_id = v_user;
  update public.audit_logs set actor_id = null where actor_id = v_user;
  update public.professional_documents set verified_by = null where verified_by = v_user;
  update public.professional_approvals set admin_id = null where admin_id = v_user;
  delete from auth.users where id = v_user;
  raise notice 'sudosuddry@gmail.com excluído';
end $$;

select
  exists(select 1 from public.users u join public.patients p on p.user_id=u.id
         where lower(trim(u.email))='lucasdpaulaferreira@gmail.com'
           and u.role='patient' and u.status='active' and p.status='active') as nova_conta_paciente_ativa,
  exists(select 1 from public.users where lower(trim(email))='sudosuddry@gmail.com') as conta_antiga_ainda_existe,
  (select count(*) from public.appointments ap
     join public.patients p on p.id=ap.patient_id
     join public.users u on u.id=p.user_id
    where lower(trim(u.email))='sudosuddry@gmail.com') as consultas_conta_antiga;
