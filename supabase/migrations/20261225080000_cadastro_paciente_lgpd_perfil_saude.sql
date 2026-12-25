-- Connect Med — cadastro inicial paciente + LGPD + perfil de saúde + exames.
-- Idempotente, colunas novas nullable: contas legadas e fila intactas.
alter table public.patients add column if not exists biological_sex text;
alter table public.patients add column if not exists is_pregnant boolean;
alter table public.patients add column if not exists pregnancy_months text;
alter table public.patients add column if not exists emergency_contact_name text;
alter table public.patients add column if not exists emergency_contact_phone text;
do $$ begin
  alter table public.patients add constraint patients_biological_sex_check
    check (biological_sex is null or biological_sex in ('homem','mulher'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.patients add constraint patients_pregnancy_check check (
    (biological_sex is distinct from 'mulher' and is_pregnant is null and pregnancy_months is null)
    or (biological_sex='mulher' and is_pregnant is null and pregnancy_months is null)
    or (biological_sex='mulher' and is_pregnant=false and pregnancy_months is null)
    or (biological_sex='mulher' and is_pregnant=true and pregnancy_months in ('1','2','3','4','5','6','7','8','9','nao_sabe')));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.patients add constraint patients_cpf_digits_check
    check (cpf is null or cpf ~ '^[0-9]{11}$');
exception when duplicate_object then null; end $$;
create unique index if not exists patients_cpf_unique_idx on public.patients(cpf) where cpf is not null;

create table if not exists public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  consent_type text not null check (consent_type in ('terms_of_use','privacy_notice','data_processing_info')),
  version text not null, accepted boolean not null default true check (accepted),
  accepted_at timestamptz not null default now(), ip_address inet, user_agent text,
  unique(user_id, consent_type, version));
alter table public.user_consents enable row level security;
revoke all on public.user_consents from public, anon;
grant select on public.user_consents to authenticated;
drop policy if exists user_consents_select_own on public.user_consents;
create policy user_consents_select_own on public.user_consents for select using (user_id=auth.uid());
create or replace function public.guard_user_consents_append_only() returns trigger
language plpgsql set search_path=public as $$ begin
  raise exception 'consentimentos são append-only'; end $$;
drop trigger if exists user_consents_append_only on public.user_consents;
create trigger user_consents_append_only before update or delete on public.user_consents
  for each row execute function public.guard_user_consents_append_only();

create table if not exists public.patient_health_profiles (
  patient_id uuid primary key references public.patients(id) on delete cascade,
  cep text, state text, city text, neighborhood text, street text, number text, complement text,
  preexisting_disease text, preexisting_detail text, allergies_flag text, allergies_detail text,
  continuous_meds text, continuous_meds_detail text, surgeries text, surgeries_detail text,
  chronic_condition text, chronic_detail text, family_history text, family_history_detail text,
  weight_kg numeric check (weight_kg is null or weight_kg between 1 and 500),
  height_cm numeric check (height_cm is null or height_cm between 30 and 280),
  bp_systolic integer check (bp_systolic is null or bp_systolic between 40 and 300),
  bp_diastolic integer check (bp_diastolic is null or bp_diastolic between 20 and 200),
  bp_measured_at date, treatment_history text, recent_surgery text, recent_surgery_detail text,
  recent_surgery_when text, smoker text, smoker_detail text, illicit_substance text, illicit_detail text,
  alcohol text, additional_info text, symptoms text, symptoms_duration text, pain text,
  pain_location text, pain_scale integer check (pain_scale is null or pain_scale between 0 and 10),
  physical_activity text, activity_detail text, activity_frequency text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.patient_health_profiles enable row level security;
revoke all on public.patient_health_profiles from public, anon;
grant select, insert, update on public.patient_health_profiles to authenticated;

create table if not exists public.patient_exam_files (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  storage_path text not null unique, original_filename text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  size_bytes integer not null check (size_bytes>0 and size_bytes<=10485760),
  title text, exam_date date, created_at timestamptz not null default now());
create index if not exists patient_exam_files_patient_idx on public.patient_exam_files(patient_id, created_at desc);
alter table public.patient_exam_files enable row level security;
revoke all on public.patient_exam_files from public, anon;
grant select, insert, delete on public.patient_exam_files to authenticated;

-- Vínculo assistencial: médico só lê saúde/exames de paciente com consulta dele.
create or replace function public.doctor_linked_to_patient(p_patient_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists (select 1 from public.appointments ap
    join public.professionals pr on pr.id=ap.professional_id
    where ap.patient_id=p_patient_id and pr.user_id=auth.uid()); $$;
revoke all on function public.doctor_linked_to_patient(uuid) from public, anon;
grant execute on function public.doctor_linked_to_patient(uuid) to authenticated;
create or replace function public.owns_patient(p_patient_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists (select 1 from public.patients where id=p_patient_id and user_id=auth.uid()); $$;
revoke all on function public.owns_patient(uuid) from public, anon;
grant execute on function public.owns_patient(uuid) to authenticated;

drop policy if exists patient_health_own_or_linked_doctor on public.patient_health_profiles;
create policy patient_health_own_or_linked_doctor on public.patient_health_profiles for select
  using (public.owns_patient(patient_id) or public.doctor_linked_to_patient(patient_id));
drop policy if exists patient_health_insert_own on public.patient_health_profiles;
create policy patient_health_insert_own on public.patient_health_profiles for insert
  with check (public.owns_patient(patient_id));
drop policy if exists patient_health_update_own on public.patient_health_profiles;
create policy patient_health_update_own on public.patient_health_profiles for update
  using (public.owns_patient(patient_id)) with check (public.owns_patient(patient_id));
drop policy if exists patient_exams_own_or_linked_doctor on public.patient_exam_files;
create policy patient_exams_own_or_linked_doctor on public.patient_exam_files for select
  using (public.owns_patient(patient_id) or public.doctor_linked_to_patient(patient_id));
drop policy if exists patient_exams_insert_own on public.patient_exam_files;
create policy patient_exams_insert_own on public.patient_exam_files for insert
  with check (public.owns_patient(patient_id));
drop policy if exists patient_exams_delete_own on public.patient_exam_files;
create policy patient_exams_delete_own on public.patient_exam_files for delete
  using (public.owns_patient(patient_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('patient-exams','patient-exams',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists patient_exams_storage_insert on storage.objects;
create policy patient_exams_storage_insert on storage.objects for insert to authenticated with check(
  bucket_id='patient-exams' and public.owns_patient(((storage.foldername(name))[1])::uuid));
drop policy if exists patient_exams_storage_read on storage.objects;
create policy patient_exams_storage_read on storage.objects for select to authenticated using(
  bucket_id='patient-exams' and (public.owns_patient(((storage.foldername(name))[1])::uuid)
    or public.doctor_linked_to_patient(((storage.foldername(name))[1])::uuid)));
drop policy if exists patient_exams_storage_delete on storage.objects;
create policy patient_exams_storage_delete on storage.objects for delete to authenticated using(
  bucket_id='patient-exams' and public.owns_patient(((storage.foldername(name))[1])::uuid));

-- Grants de edição do próprio paciente (sem papel/status/aprovação).
grant update (birth_date, cpf, allergies, biological_sex, is_pregnant, pregnancy_months,
  emergency_contact_name, emergency_contact_phone) on public.patients to authenticated;

-- Cadastro novo de paciente: valida no servidor e grava consentimentos.
-- Só quando requested_role='patient' explícito (criação manual de admin no
-- painel, sem esse metadado, não é bloqueada; contas legadas não mudam).
create or replace function public.validate_patient_signup() returns trigger
language plpgsql security definer set search_path=public as $$
declare m jsonb := coalesce(new.raw_user_meta_data,'{}'::jsonb); v_cpf text; s1 int:=0; s2 int:=0; i int;
begin
  if m->>'requested_role' is distinct from 'patient' then return new; end if;
  v_cpf := regexp_replace(coalesce(m->>'cpf',''),'\D','','g');
  if coalesce((m->>'terms_consent')::boolean,false) is not true
     or coalesce((m->>'privacy_notice_consent')::boolean,false) is not true
     or coalesce((m->>'data_processing_consent')::boolean,false) is not true then
    raise exception 'aceites obrigatórios não marcados'; end if;
  if length(v_cpf)<>11 or v_cpf ~ '^([0-9])\1{10}$' then raise exception 'CPF inválido'; end if;
  for i in 1..9 loop s1:=s1+substr(v_cpf,i,1)::int*(11-i); end loop;
  for i in 1..10 loop s2:=s2+substr(v_cpf,i,1)::int*(12-i); end loop;
  if (case when (s1*10)%11=10 then 0 else (s1*10)%11 end)<>substr(v_cpf,10,1)::int
     or (case when (s2*10)%11=10 then 0 else (s2*10)%11 end)<>substr(v_cpf,11,1)::int
    then raise exception 'CPF inválido'; end if;
  if exists(select 1 from public.patients p where p.cpf=v_cpf) then raise exception 'CPF já cadastrado'; end if;
  if coalesce(m->>'biological_sex','') not in ('homem','mulher') then raise exception 'sexo biológico obrigatório'; end if;
  if m->>'biological_sex'='mulher' and (m->>'is_pregnant') is null then raise exception 'gestante obrigatório'; end if;
  if coalesce((m->>'is_pregnant')::boolean,false) and coalesce(m->>'pregnancy_months','') not in ('1','2','3','4','5','6','7','8','9','nao_sabe')
    then raise exception 'meses de gestação obrigatórios'; end if;
  if length(trim(coalesce(m->>'emergency_contact_name','')))<3
     or length(regexp_replace(coalesce(m->>'emergency_contact_phone',''),'\D','','g'))<10
    then raise exception 'contato de emergência obrigatório'; end if;
  return new;
end $$;
drop trigger if exists validate_patient_signup_trigger on auth.users;
create trigger validate_patient_signup_trigger before insert on auth.users
  for each row execute function public.validate_patient_signup();

create or replace function public.record_patient_signup_details() returns trigger
language plpgsql security definer set search_path=public as $$
declare m jsonb := coalesce(new.raw_user_meta_data,'{}'::jsonb); v text;
begin
  if m->>'requested_role' is distinct from 'patient' then return new; end if;
  v := coalesce(nullif(m->>'consent_version',''),'2026-12-25-v2');
  update public.patients set biological_sex=m->>'biological_sex',
    is_pregnant=case when m->>'biological_sex'='mulher' then (m->>'is_pregnant')::boolean else null end,
    pregnancy_months=case when coalesce((m->>'is_pregnant')::boolean,false) then m->>'pregnancy_months' else null end,
    emergency_contact_name=nullif(trim(m->>'emergency_contact_name'),''),
    emergency_contact_phone=regexp_replace(coalesce(m->>'emergency_contact_phone',''),'\D','','g')
  where user_id=new.id;
  insert into public.user_consents(user_id,consent_type,version,accepted,user_agent) values
    (new.id,'terms_of_use',v,true,nullif(m->>'user_agent','')),
    (new.id,'privacy_notice',v,true,nullif(m->>'user_agent','')),
    (new.id,'data_processing_info',v,true,nullif(m->>'user_agent',''))
  on conflict(user_id,consent_type,version) do nothing;
  return new;
end $$;
-- Nome ordena depois de handle_new_user/record_signup_consents (alfabético no Postgres).
drop trigger if exists zz_record_patient_signup_details on auth.users;
create trigger zz_record_patient_signup_details after insert on auth.users
  for each row execute function public.record_patient_signup_details();

select id,public,file_size_limit from storage.buckets where id='patient-exams';
select tablename from pg_tables where schemaname='public'
  and tablename in ('user_consents','patient_health_profiles','patient_exam_files') order by tablename;
