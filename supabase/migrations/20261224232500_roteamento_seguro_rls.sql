-- Connect Med — roteamento seguro: cadastro real, sem autopromoção e
-- notificações desligadas. Migration aditiva; não apaga dados.
-- O cliente nunca escolhe admin: o trigger aceita só paciente ou
-- profissional pendente. Papel/status/aprovação só mudam por admin/banco.

-- 1) Perfil automático e seguro na criação da conta no Supabase Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text := coalesce(new.raw_user_meta_data ->> 'requested_role', 'patient');
  final_role public.user_role := case
    when requested_role = 'professional' then 'professional'::public.user_role
    else 'patient'::public.user_role
  end;
  requested_specialty text := new.raw_user_meta_data ->> 'specialty_id';
  requested_council text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'council', '')), '');
  requested_price integer := nullif(new.raw_user_meta_data ->> 'price_cents', '')::integer;
begin
  insert into public.users (id, name, email, role, status)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    new.email,
    final_role,
    'active'
  )
  on conflict (id) do nothing;

  if final_role = 'professional'
     and requested_council is not null
     and exists (select 1 from public.specialties s where s.id = requested_specialty and s.active) then
    insert into public.professionals (
      user_id, specialty_id, council, bio, price_cents, approved, online, status
    ) values (
      new.id, requested_specialty, requested_council,
      'Profissional recém-cadastrado no Connect Med.',
      greatest(coalesce(requested_price, 0), 0), false, false, 'pending'
    )
    on conflict (user_id) do nothing;
  elsif final_role = 'patient' then
    insert into public.patients (user_id, status)
    values (new.id, 'active')
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_connect_med on auth.users;
create trigger on_auth_user_created_connect_med
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2) Perfil próprio com status para middleware/cliente negarem suspensos.
drop function if exists public.my_profile();
create or replace function public.my_profile()
returns table (name text, role public.user_role, admin_role text, email text, status text)
language sql stable security definer set search_path = public as $$
  select u.name, u.role, u.admin_role, u.email, u.status
  from public.users u
  where u.id = auth.uid();
$$;
revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

-- 3) Grants mínimos. RLS decide a linha; grant decide a operação/coluna.
revoke all on public.users, public.patients, public.specialties,
  public.professionals, public.appointments, public.payments,
  public.medical_records, public.prescriptions, public.notifications,
  public.audit_logs, public.professional_documents,
  public.professional_approvals, public.availability,
  public.schedule_blocks, public.support_tickets, public.support_messages
from anon, authenticated;

grant select on public.specialties to anon, authenticated;
grant select on public.professionals to anon, authenticated;
grant select on public.users, public.patients, public.appointments,
  public.payments, public.medical_records, public.prescriptions,
  public.audit_logs, public.professional_documents,
  public.professional_approvals, public.availability,
  public.schedule_blocks, public.support_tickets, public.support_messages
to authenticated;
grant select on public.availability to anon;
grant update (name, phone) on public.users to authenticated;
grant update (birth_date, cpf, allergies) on public.patients to authenticated;
grant update (council, bio, price_cents, online, category, council_type,
  council_number, council_state, modalities) on public.professionals to authenticated;
grant insert on public.appointments, public.medical_records,
  public.prescriptions, public.audit_logs, public.professional_documents,
  public.availability, public.schedule_blocks, public.support_tickets,
  public.support_messages to authenticated;
grant update on public.appointments, public.medical_records,
  public.availability, public.schedule_blocks, public.support_tickets
to authenticated;
grant delete on public.availability, public.schedule_blocks to authenticated;
-- notifications: nenhum grant. Função desligada até ser religada de propósito.

-- 4) Policies separadas por operação (sem "for all" amplo nos perfis).
drop policy if exists users_self on public.users;
drop policy if exists users_admin_all on public.users;
drop policy if exists users_select_self_admin on public.users;
create policy users_select_self_admin on public.users for select
  using (id = auth.uid() or public.is_admin());
drop policy if exists users_update_self_admin on public.users;
create policy users_update_self_admin on public.users for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

drop policy if exists patients_self on public.patients;
drop policy if exists patients_admin_all on public.patients;
drop policy if exists patients_select_self_admin on public.patients;
create policy patients_select_self_admin on public.patients for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists patients_update_self_admin on public.patients;
create policy patients_update_self_admin on public.patients for update
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists professionals_self_update on public.professionals;
drop policy if exists professionals_admin_all on public.professionals;
drop policy if exists professionals_read_approved on public.professionals;
create policy professionals_read_approved on public.professionals for select
  using ((approved and status = 'approved') or user_id = auth.uid() or public.is_admin());
drop policy if exists professionals_update_self_admin on public.professionals;
create policy professionals_update_self_admin on public.professionals for update
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- Admin aprova/suspende profissional e paciente por RPC auditável, porque
-- as colunas sensíveis não têm grant de update para authenticated.
create or replace function public.admin_set_professional_status(
  p_professional_id uuid, p_status text, p_justification text default ''
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem permissão'; end if;
  if p_status not in ('pending','in_review','correction_requested','approved','rejected','suspended','inactive') then
    raise exception 'status inválido';
  end if;
  update public.professionals
     set status = p_status, approved = (p_status = 'approved'),
         review_note = nullif(p_justification, '')
   where id = p_professional_id;
  if not found then raise exception 'profissional não encontrado'; end if;
  insert into public.professional_approvals (professional_id, admin_id, decision, justification)
  values (p_professional_id, auth.uid(),
    case when p_status = 'approved' then 'approved'
         when p_status = 'rejected' then 'rejected'
         when p_status = 'correction_requested' then 'correction_requested'
         when p_status = 'suspended' then 'suspended'
         else 'reactivated' end,
    p_justification);
end;
$$;
revoke all on function public.admin_set_professional_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_professional_status(uuid, text, text) to authenticated;

create or replace function public.admin_set_patient_status(
  p_patient_id uuid, p_status text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem permissão'; end if;
  if p_status not in ('active','suspended','inactive') then raise exception 'status inválido'; end if;
  update public.patients set status = p_status where id = p_patient_id;
  if not found then
    -- Paciente que só existe em public.users também pode ser suspenso.
    update public.users set status = p_status where id = p_patient_id and role = 'patient';
    if not found then raise exception 'paciente não encontrado'; end if;
  end if;
end;
$$;
revoke all on function public.admin_set_patient_status(uuid, text) from public, anon;
grant execute on function public.admin_set_patient_status(uuid, text) to authenticated;

-- 5) Consultas/pagamentos/clínico: participantes reais, admin fora do clínico.
drop policy if exists appointments_participants on public.appointments;
drop policy if exists appointments_admin_all on public.appointments;
drop policy if exists appointments_select_participants_admin on public.appointments;
create policy appointments_select_participants_admin on public.appointments for select
  using (public.is_admin()
    or patient_id in (select id from public.patients where user_id = auth.uid())
    or professional_id in (select id from public.professionals where user_id = auth.uid()));
drop policy if exists appointments_insert_patient on public.appointments;
create policy appointments_insert_patient on public.appointments for insert
  with check (
    public.current_role() = 'patient'
    and patient_id in (select id from public.patients where user_id = auth.uid())
    and professional_id in (select id from public.professionals where approved and status = 'approved')
  );
drop policy if exists appointments_update_admin on public.appointments;
create policy appointments_update_admin on public.appointments for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists payments_read on public.payments;
drop policy if exists payments_admin_read on public.payments;
create policy payments_read on public.payments for select
  using (public.is_admin() or appointment_id in (
    select a.id from public.appointments a
    left join public.patients pa on pa.id = a.patient_id
    left join public.professionals pr on pr.id = a.professional_id
    where pa.user_id = auth.uid() or pr.user_id = auth.uid()
  ));

drop policy if exists records_author on public.medical_records;
create policy records_author on public.medical_records for select
  using (professional_id in (select id from public.professionals where user_id = auth.uid()));
drop policy if exists records_insert_author on public.medical_records;
create policy records_insert_author on public.medical_records for insert
  with check (professional_id in (select id from public.professionals where user_id = auth.uid()));
drop policy if exists records_update_author on public.medical_records;
create policy records_update_author on public.medical_records for update
  using (professional_id in (select id from public.professionals where user_id = auth.uid()))
  with check (professional_id in (select id from public.professionals where user_id = auth.uid()));

drop policy if exists prescriptions_read on public.prescriptions;
create policy prescriptions_read on public.prescriptions for select
  using (professional_id in (select id from public.professionals where user_id = auth.uid())
    or appointment_id in (
      select a.id from public.appointments a
      join public.patients pa on pa.id = a.patient_id where pa.user_id = auth.uid()));
drop policy if exists prescriptions_write on public.prescriptions;
create policy prescriptions_write on public.prescriptions for insert
  with check (professional_id in (select id from public.professionals where user_id = auth.uid()));

-- 6) Suporte/documentos/agenda/auditoria sem escrita cruzada.
drop policy if exists tickets_rw on public.support_tickets;
drop policy if exists tickets_admin_all on public.support_tickets;
create policy tickets_select on public.support_tickets for select
  using (public.is_admin() or requester_id = auth.uid());
drop policy if exists tickets_insert_self on public.support_tickets;
create policy tickets_insert_self on public.support_tickets for insert
  with check (requester_id = auth.uid());
drop policy if exists tickets_update_admin on public.support_tickets;
create policy tickets_update_admin on public.support_tickets for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists ticket_messages_rw on public.support_messages;
drop policy if exists ticket_messages_admin_all on public.support_messages;
create policy ticket_messages_select on public.support_messages for select
  using (public.is_admin() or (internal = false and ticket_id in (
    select id from public.support_tickets where requester_id = auth.uid())));
drop policy if exists ticket_messages_insert on public.support_messages;
create policy ticket_messages_insert on public.support_messages for insert
  with check (author_id = auth.uid() and (
    public.is_admin()
    or (internal = false and ticket_id in (
      select id from public.support_tickets where requester_id = auth.uid()))));

drop policy if exists prof_docs_admin on public.professional_documents;
create policy prof_docs_select on public.professional_documents for select
  using (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));
drop policy if exists prof_docs_insert_self on public.professional_documents;
create policy prof_docs_insert_self on public.professional_documents for insert
  with check (status = 'pending' and professional_id in (
    select id from public.professionals where user_id = auth.uid()));

drop policy if exists prof_approvals_admin on public.professional_approvals;
create policy prof_approvals_admin on public.professional_approvals for select
  using (public.is_admin());

drop policy if exists availability_read on public.availability;
create policy availability_read on public.availability for select using (true);
drop policy if exists availability_write on public.availability;
create policy availability_insert on public.availability for insert
  with check (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));
drop policy if exists availability_update on public.availability;
create policy availability_update on public.availability for update
  using (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()))
  with check (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));
drop policy if exists availability_delete on public.availability;
create policy availability_delete on public.availability for delete
  using (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));

drop policy if exists schedule_blocks_rw on public.schedule_blocks;
create policy schedule_blocks_select on public.schedule_blocks for select
  using (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));
drop policy if exists schedule_blocks_insert on public.schedule_blocks;
create policy schedule_blocks_insert on public.schedule_blocks for insert
  with check (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));
drop policy if exists schedule_blocks_update on public.schedule_blocks;
create policy schedule_blocks_update on public.schedule_blocks for update
  using (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()))
  with check (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));
drop policy if exists schedule_blocks_delete on public.schedule_blocks;
create policy schedule_blocks_delete on public.schedule_blocks for delete
  using (public.is_admin() or professional_id in (
    select id from public.professionals where user_id = auth.uid()));

drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs for select using (public.is_admin());
drop policy if exists audit_insert_admin on public.audit_logs;
create policy audit_insert_admin on public.audit_logs for insert
  with check (public.is_admin() and actor_id = auth.uid());

drop policy if exists notifications_self on public.notifications;
