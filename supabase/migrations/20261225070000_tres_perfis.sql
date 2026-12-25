-- Connect Med — 3 perfis fechados: paciente, médico CRM/RQE, Superadministradora.
-- Sem MFA/pagamento/domínio inventados. Idempotente, sem apagar dados.
alter table public.professionals add column if not exists rqe_number text;
alter table public.users add column if not exists consent_version text;
alter table public.users add column if not exists lgpd_consent_at timestamptz;
alter table public.users add column if not exists telemedicine_consent_at timestamptz;
alter table public.users add column if not exists terms_consent_at timestamptz;
-- Backoffice único: qualquer admin legado vira superadmin.
update public.users set admin_role='superadmin' where role='admin';
do $$ begin
  alter table public.users add constraint users_admin_role_super_only
    check (role <> 'admin' or admin_role is null or admin_role='superadmin');
exception when duplicate_object then null; end $$;
-- Médico exclusivo CRM: novos registros/updates fora de CRM são rejeitados.
-- Linhas legadas não são apagadas; aprovação deve conferir CRM/RQE.
create or replace function public.guard_doctor_crm() returns trigger
language plpgsql set search_path=public as $$
begin
  if tg_op='INSERT' or new.council_type is distinct from old.council_type then
    if upper(coalesce(new.council_type,'CRM')) <> 'CRM' then
      raise exception 'perfil médico exige CRM (RQE opcional)';
    end if;
  end if;
  new.council_type := 'CRM';
  if new.category is not null and new.category !~* 'médic' then
    raise exception 'perfil médico exclusivo para médicos';
  end if;
  return new;
end $$;
drop trigger if exists professionals_doctor_crm_guard on public.professionals;
create trigger professionals_doctor_crm_guard before insert or update on public.professionals
  for each row execute function public.guard_doctor_crm();
-- Consentimentos versionados gravados a partir dos metadados do cadastro.
create or replace function public.record_signup_consents() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  update public.users set
    consent_version = coalesce(new.raw_user_meta_data->>'consent_version','2026-12-25-v1'),
    lgpd_consent_at = case when coalesce((new.raw_user_meta_data->>'lgpd_consent')::boolean,false) then now() else lgpd_consent_at end,
    telemedicine_consent_at = case when coalesce((new.raw_user_meta_data->>'telemedicine_consent')::boolean,false) then now() else telemedicine_consent_at end,
    terms_consent_at = case when coalesce((new.raw_user_meta_data->>'terms_consent')::boolean,false) then now() else terms_consent_at end
  where id=new.id;
  update public.professionals set rqe_number=nullif(trim(coalesce(new.raw_user_meta_data->>'rqe_number','')),'')
  where user_id=new.id;
  return new;
end $$;
drop trigger if exists on_auth_user_consents on auth.users;
create trigger on_auth_user_consents after insert on auth.users
  for each row execute function public.record_signup_consents();
-- Backoffice: só Superadministradora.
create or replace function public.admin_backoffice_role() returns text
language sql stable security definer set search_path=public as $$
  select 'SUPER_ADMIN' from public.users
  where id=auth.uid() and role='admin' and status='active'
    and coalesce(admin_role,'superadmin')='superadmin' $$;
create or replace function public.admin_require(p_perm text) returns text
language plpgsql stable security definer set search_path=public as $$
declare v_role text:=public.admin_backoffice_role();
begin
  if v_role is null then raise exception 'sem acesso de Superadministradora'; end if;
  return v_role;
end $$;
revoke all on function public.admin_backoffice_role(),public.admin_require(text) from public,anon,authenticated;
select proname from pg_proc where pronamespace='public'::regnamespace
  and proname in ('admin_backoffice_role','admin_require','guard_doctor_crm','record_signup_consents')
order by proname;
