-- Connect Med — especialidades múltiplas do profissional + correção da
-- aprovação no admin.
-- Causa de "não consigo aprovar": a função admin_set_professional_status
-- não existia no banco de produção (parte da migration de roteamento
-- seguro não foi aplicada). Esta migration é aditiva/idempotente: cria a
-- coluna specialty_ids, recria as funções de status e as policies que
-- faltavam, e libera a leitura pública só de profissionais aprovados.
-- Rodar no Supabase Dashboard → SQL Editor do projeto conect-med.

-- 1) Várias especialidades por profissional. specialty_id continua sendo a
--    principal (compatibilidade); specialty_ids lista todas as escolhidas.
alter table public.professionals
  add column if not exists specialty_ids text[] not null default '{}';
update public.professionals
   set specialty_ids = array[specialty_id]
 where specialty_id is not null
   and (specialty_ids is null or cardinality(specialty_ids) = 0);
create index if not exists professionals_specialty_ids_idx
  on public.professionals using gin (specialty_ids);

-- 2) Cadastro grava todas as especialidades escolhidas (só as ativas no
--    catálogo), sem resumo profissional e sem escolha de modalidades.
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
  requested_phone text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), '');
  requested_birth_date date;
  requested_cpf text := nullif(regexp_replace(coalesce(new.raw_user_meta_data ->> 'cpf', ''), '\D', '', 'g'), '');
  requested_allergies text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'allergies', '')), '');
  requested_specialties text[] := array(
    select s.id
    from unnest(string_to_array(
      coalesce(nullif(new.raw_user_meta_data ->> 'specialty_ids', ''),
               new.raw_user_meta_data ->> 'specialty_id', ''), ',')) as wanted(id)
    join public.specialties s on s.id = trim(wanted.id) and s.active
  );
  requested_council text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'council', '')), '');
  requested_category text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'category', '')), '');
  requested_council_type text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'council_type', '')), '');
  requested_council_number text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'council_number', '')), '');
  requested_council_state text := nullif(upper(trim(coalesce(new.raw_user_meta_data ->> 'council_state', ''))), '');
  requested_price integer := nullif(new.raw_user_meta_data ->> 'price_cents', '')::integer;
begin
  begin
    requested_birth_date := nullif(new.raw_user_meta_data ->> 'birth_date', '')::date;
  exception when others then
    requested_birth_date := null;
  end;
  if requested_cpf is not null and length(requested_cpf) <> 11 then
    requested_cpf := null;
  end if;

  insert into public.users (id, name, email, role, status, phone)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    new.email,
    final_role,
    'active',
    requested_phone
  )
  on conflict (id) do nothing;

  if final_role = 'professional'
     and requested_council is not null
     and coalesce(cardinality(requested_specialties), 0) > 0 then
    insert into public.professionals (
      user_id, specialty_id, specialty_ids, council, bio, price_cents,
      approved, online, status, category, council_type, council_number,
      council_state, modalities
    ) values (
      new.id, requested_specialties[1], requested_specialties, requested_council,
      null, greatest(coalesce(requested_price, 0), 0), false, false, 'pending',
      requested_category, requested_council_type, requested_council_number,
      requested_council_state, array['video', 'chat']
    )
    on conflict (user_id) do nothing;
  elsif final_role = 'patient' then
    insert into public.patients (user_id, status, birth_date, cpf, allergies)
    values (new.id, 'active', requested_birth_date, requested_cpf, requested_allergies)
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

-- 3) Aprovação pelo admin (a função que faltava em produção).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'admin');
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, anon;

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
    update public.users set status = p_status where id = p_patient_id and role = 'patient';
    if not found then raise exception 'paciente não encontrado'; end if;
  end if;
end;
$$;
revoke all on function public.admin_set_patient_status(uuid, text) from public, anon;
grant execute on function public.admin_set_patient_status(uuid, text) to authenticated;

-- 4) Policies de perfil/profissional (parte que faltava) + leitura pública
--    somente do nome de profissional aprovado, para busca/agendamento.
drop policy if exists users_self on public.users;
drop policy if exists users_admin_all on public.users;
drop policy if exists users_select_self_admin on public.users;
create policy users_select_self_admin on public.users for select
  using (id = auth.uid() or public.is_admin());
drop policy if exists users_update_self_admin on public.users;
create policy users_update_self_admin on public.users for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
drop policy if exists users_public_approved_professional on public.users;
create policy users_public_approved_professional on public.users for select
  using (exists (
    select 1 from public.professionals p
    where p.user_id = users.id and p.approved and p.status = 'approved'
  ));
grant select (id, name) on public.users to anon;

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
grant select on public.professionals to anon, authenticated;
grant update (specialty_id, specialty_ids) on public.professionals to authenticated;

-- Conferência: função de aprovação existe e coluna criada.
select proname from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('admin_set_professional_status', 'admin_set_patient_status');
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'professionals'
   and column_name = 'specialty_ids';
