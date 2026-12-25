-- Connect Med — correção do conflito demo x produção no painel administrativo.
-- Causa do banner "sem acesso": tabelas criadas pelo SQL Editor podem ficar
-- sem GRANT para o papel authenticated e as policies dependiam só de
-- current_role(). Esta migration é aditiva/idempotente e não apaga dados.
-- Rodar no Supabase Dashboard → SQL Editor do projeto conect-med.

-- 1) Grants: RLS continua decidindo linha a linha; sem grant, nem a policy roda.
grant select, insert, update on public.users, public.patients, public.professionals,
  public.appointments, public.support_tickets, public.support_messages,
  public.professional_documents, public.professional_approvals,
  public.availability, public.schedule_blocks to authenticated;
grant select on public.payments, public.specialties, public.audit_logs to authenticated;
grant insert on public.audit_logs, public.notifications to authenticated;
grant select, update on public.notifications to authenticated;
grant select on public.specialties, public.professionals to anon;

-- 2) Helper de papel sem recursão (security definer, search_path fixo).
create or replace function public.current_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.users where id = auth.uid();
$$;
revoke all on function public.current_role() from public;
grant execute on function public.current_role() to authenticated, anon;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'admin');
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 3) Policies explícitas de leitura/gestão para o administrador.
--    (Prontuário e receita continuam fora do admin operacional.)
drop policy if exists users_admin_all on public.users;
create policy users_admin_all on public.users for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists patients_admin_all on public.patients;
create policy patients_admin_all on public.patients for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists professionals_admin_all on public.professionals;
create policy professionals_admin_all on public.professionals for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists appointments_admin_all on public.appointments;
create policy appointments_admin_all on public.appointments for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists payments_admin_read on public.payments;
create policy payments_admin_read on public.payments for select
  using (public.is_admin());
drop policy if exists tickets_admin_all on public.support_tickets;
create policy tickets_admin_all on public.support_tickets for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists ticket_messages_admin_all on public.support_messages;
create policy ticket_messages_admin_all on public.support_messages for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs for select
  using (public.is_admin());

-- 4) Conta administrativa do Sudo como superadministrador.
update public.users set role = 'admin', admin_role = 'superadmin', status = 'active'
where email = 'https.ddry@gmail.com';

-- Conferência: 1 linha, role = admin, admin_role = superadmin.
select email, role, admin_role, status from public.users
where email = 'https.ddry@gmail.com';
