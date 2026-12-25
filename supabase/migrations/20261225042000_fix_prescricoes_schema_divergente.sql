-- Connect Med - CORRETIVA 2 das prescricoes (schema divergente no banco).
-- Banco tinha colunas extras (prescription_number, patient_snapshot,
-- signature_hash, revoke_reason etc.) e faltavam pdf_sha256,
-- signature_provider, clinical_notes, cid_code, version, revoked_reason.
-- Idempotente, NAO apaga dados: colunas/tabelas extras ficam; so remove
-- triggers/policies/constraints/funcoes divergentes e recria os do codigo
-- publicado. Rodar INTEIRA, de uma vez, no SQL Editor do conect-med.
-- 0) Limpeza de objetos divergentes (sem tocar em dados).
do $$
declare r record;
begin
for r in select tgname, relname from pg_trigger t join pg_class c on c.oid=t.tgrelid
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and not t.tgisinternal
and relname in ('prescriptions','prescription_items','prescription_logs','prescription_audit_events','medications_catalog')
loop execute format('drop trigger if exists %I on public.%I',r.tgname,r.relname); end loop;
for r in select policyname, tablename from pg_policies where schemaname='public'
and tablename in ('prescriptions','prescription_items','prescription_logs','prescription_audit_events','medications_catalog')
loop execute format('drop policy if exists %I on public.%I',r.policyname,r.tablename); end loop;
for r in select conname, relname from pg_constraint k join pg_class c on c.oid=k.conrelid
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and k.contype='c'
and relname in ('prescriptions','prescription_items','prescription_audit_events','medications_catalog')
loop execute format('alter table public.%I drop constraint if exists %I',r.relname,r.conname); end loop;
for r in select p.oid::regprocedure as sig from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('search_medications','create_prescription_draft',
'get_prescription','list_my_prescriptions','update_prescription_draft','add_prescription_item',
'delete_prescription_item','begin_sign_prescription','complete_sign_prescription',
'fail_sign_prescription','revoke_prescription','record_prescription_download','verify_prescription',
'log_prescription_event','guard_prescription_immutable','guard_prescription_item_draft',
'prescriptions_guard_immutable','prescription_items_guard','prescription_logs_guard',
'prescriptions_touch_updated_at','my_professional_id','normalize_search_text')
loop execute format('drop function if exists %s cascade',r.sig); end loop;
end $$;
create extension if not exists pg_trgm;
create table if not exists public.medications_catalog (
id uuid primary key default gen_random_uuid(),
anvisa_registry text unique,
commercial_name text not null,
active_ingredient text not null,
presentation text not null,
manufacturer text,
therapeutic_class text,
recipe_type text not null default 'simple'
check (recipe_type in ('simple','antimicrobial','special_control','notification')),
default_dosage_reference text,
search_text text not null,
is_active boolean not null default true,
source_version text,
updated_at timestamptz not null default now()
);
create index if not exists medications_catalog_search_trgm_idx
on public.medications_catalog using gin (search_text gin_trgm_ops);
alter table public.medications_catalog add column if not exists anvisa_registry text;
alter table public.medications_catalog add column if not exists commercial_name text;
alter table public.medications_catalog add column if not exists active_ingredient text;
alter table public.medications_catalog add column if not exists presentation text;
alter table public.medications_catalog add column if not exists manufacturer text;
alter table public.medications_catalog add column if not exists therapeutic_class text;
alter table public.medications_catalog add column if not exists recipe_type text not null default 'simple';
alter table public.medications_catalog add column if not exists default_dosage_reference text;
alter table public.medications_catalog add column if not exists search_text text not null default '';
alter table public.medications_catalog add column if not exists is_active boolean not null default true;
alter table public.medications_catalog add column if not exists source_version text;
alter table public.medications_catalog add column if not exists updated_at timestamptz not null default now();

create table if not exists public.prescriptions (
id uuid primary key default gen_random_uuid(),
appointment_id uuid references public.appointments (id),
professional_id uuid references public.professionals (id),
content text,
signature_ref text,
created_at timestamptz not null default now()
);
alter table public.prescriptions add column if not exists appointment_id uuid references public.appointments (id);
alter table public.prescriptions add column if not exists professional_id uuid references public.professionals (id);
alter table public.prescriptions add column if not exists content text;
alter table public.prescriptions add column if not exists signature_ref text;
alter table public.prescriptions add column if not exists created_at timestamptz not null default now();
drop trigger if exists prescriptions_immutable on public.prescriptions;
alter table public.prescriptions alter column content drop not null;
alter table public.prescriptions add column if not exists patient_id uuid references public.patients (id);
alter table public.prescriptions add column if not exists recipe_type text not null default 'simple';
alter table public.prescriptions add column if not exists status text not null default 'draft';
alter table public.prescriptions add column if not exists clinical_notes text;
alter table public.prescriptions add column if not exists cid_code varchar(16);
alter table public.prescriptions add column if not exists verification_code varchar(32);
alter table public.prescriptions add column if not exists pdf_storage_key text;
alter table public.prescriptions add column if not exists pdf_sha256 varchar(64);
alter table public.prescriptions add column if not exists signature_provider varchar(64);
alter table public.prescriptions add column if not exists signature_metadata jsonb not null default '{}'::jsonb;
alter table public.prescriptions add column if not exists version integer not null default 1;
alter table public.prescriptions add column if not exists updated_at timestamptz not null default now();
alter table public.prescriptions add column if not exists signed_at timestamptz;
alter table public.prescriptions add column if not exists revoked_at timestamptz;
alter table public.prescriptions add column if not exists revoked_reason text;
update public.prescriptions pr
set patient_id = coalesce(pr.patient_id, ap.patient_id),
status = case when pr.content is not null and pr.signed_at is null
and pr.signature_provider is null then 'signed' else pr.status end,
signature_provider = coalesce(pr.signature_provider,
case when pr.content is not null then 'legacy_text' end),
signature_metadata = case when pr.content is not null
then pr.signature_metadata || '{"legacy":true}'::jsonb else pr.signature_metadata end
from public.appointments ap
where ap.id = pr.appointment_id and pr.signature_provider is null;
do $$
declare c text;
begin
foreach c in array array['prescription_number','control_number','patient_snapshot',
'professional_snapshot','clinical_indication','observations','signature_method',
'signature_hash','pdf_url','valid_until','revoked_by','revoke_reason'] loop
if exists (select 1 from information_schema.columns where table_schema='public'
and table_name='prescriptions' and column_name=c) then
execute format('alter table public.prescriptions alter column %I drop not null',c);
end if; end loop;
if exists (select 1 from information_schema.columns where table_schema='public'
and table_name='prescriptions' and column_name='signature_hash') then
execute 'update public.prescriptions set pdf_sha256=coalesce(pdf_sha256,signature_hash)';
end if;
if exists (select 1 from information_schema.columns where table_schema='public'
and table_name='prescriptions' and column_name='signature_method') then
execute 'update public.prescriptions set signature_provider=coalesce(signature_provider,signature_method)';
end if;
if exists (select 1 from information_schema.columns where table_schema='public'
and table_name='prescriptions' and column_name='revoke_reason') then
execute 'update public.prescriptions set revoked_reason=coalesce(revoked_reason,revoke_reason)';
end if;
if exists (select 1 from information_schema.columns where table_schema='public'
and table_name='prescriptions' and column_name='observations') then
execute 'update public.prescriptions set clinical_notes=coalesce(clinical_notes,observations)';
end if;
end $$;

do $$ begin
alter table public.prescriptions add constraint prescriptions_recipe_type_check
check (recipe_type in ('simple','antimicrobial','special_control','notification','exam_request','certificate'));
exception when duplicate_object then null; end $$;
do $$ begin
alter table public.prescriptions add constraint prescriptions_status_check
check (status in ('draft','signing','signed','revoked','cancelled'));
exception when duplicate_object then null; end $$;
create unique index if not exists prescriptions_verification_code_uidx
on public.prescriptions (verification_code) where verification_code is not null;
create index if not exists prescriptions_appointment_idx on public.prescriptions (appointment_id);
create index if not exists prescriptions_patient_idx on public.prescriptions (patient_id);
create index if not exists prescriptions_status_signed_idx on public.prescriptions (status, signed_at);
create index if not exists prescriptions_professional_status_idx
on public.prescriptions (professional_id, status);
create table if not exists public.prescription_items (
id uuid primary key default gen_random_uuid(),
prescription_id uuid not null references public.prescriptions (id) on delete cascade,
item_kind text not null check (item_kind in ('medication','exam','procedure','orientation')),
catalog_medication_id uuid references public.medications_catalog (id),
free_text boolean not null default false,
name text not null,
active_ingredient text,
presentation text,
dosage_text text not null,
route varchar(60),
frequency varchar(100),
duration varchar(100),
quantity varchar(80),
continuous_use boolean not null default false,
instructions text,
sort_order integer not null default 0,
created_at timestamptz not null default now(),
updated_at timestamptz not null default now(),
check (
(item_kind = 'medication' and free_text = false and catalog_medication_id is not null)
or (free_text = true and catalog_medication_id is null)
or (item_kind <> 'medication' and catalog_medication_id is null)
)
);
create index if not exists prescription_items_prescription_idx
on public.prescription_items (prescription_id, sort_order);
alter table public.prescription_items add column if not exists item_kind text not null default 'medication';
alter table public.prescription_items add column if not exists catalog_medication_id uuid references public.medications_catalog (id);
alter table public.prescription_items add column if not exists free_text boolean not null default true;
alter table public.prescription_items add column if not exists name text not null default '';
alter table public.prescription_items add column if not exists active_ingredient text;
alter table public.prescription_items add column if not exists presentation text;
alter table public.prescription_items add column if not exists dosage_text text not null default '';
alter table public.prescription_items add column if not exists route varchar(60);
alter table public.prescription_items add column if not exists frequency varchar(100);
alter table public.prescription_items add column if not exists duration varchar(100);
alter table public.prescription_items add column if not exists quantity varchar(80);
alter table public.prescription_items add column if not exists continuous_use boolean not null default false;
alter table public.prescription_items add column if not exists instructions text;
alter table public.prescription_items add column if not exists sort_order integer not null default 0;
alter table public.prescription_items add column if not exists created_at timestamptz not null default now();
alter table public.prescription_items add column if not exists updated_at timestamptz not null default now();

create table if not exists public.prescription_audit_events (
id bigint generated always as identity primary key,
prescription_id uuid not null references public.prescriptions (id) on delete cascade,
actor_id uuid references public.users (id) on delete set null,
event_type varchar(40) not null check (event_type in
('draft_created','item_added','item_updated','item_removed','free_text_added',
'preview_generated','sign_started','signed','sign_failed','downloaded',
'shared','revoked','verification_checked')),
metadata jsonb not null default '{}'::jsonb,
created_at timestamptz not null default now()
);
create index if not exists prescription_audit_prescription_idx
on public.prescription_audit_events (prescription_id, created_at);
alter table public.prescription_audit_events add column if not exists prescription_id uuid references public.prescriptions (id) on delete cascade;
alter table public.prescription_audit_events add column if not exists actor_id uuid references public.users (id) on delete set null;
alter table public.prescription_audit_events add column if not exists event_type varchar(40) not null default 'draft_created';
alter table public.prescription_audit_events add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.prescription_audit_events add column if not exists created_at timestamptz not null default now();

alter table public.medications_catalog enable row level security;
alter table public.prescription_items enable row level security;
alter table public.prescription_audit_events enable row level security;
revoke all on public.medications_catalog, public.prescription_items,
public.prescription_audit_events from anon, authenticated;
revoke insert, update, delete on public.prescriptions from anon, authenticated;
grant select on public.medications_catalog to authenticated;
grant select on public.prescriptions, public.prescription_items,
public.prescription_audit_events to authenticated;
drop policy if exists medications_catalog_read on public.medications_catalog;
create policy medications_catalog_read on public.medications_catalog
for select using (is_active);
drop policy if exists prescriptions_read on public.prescriptions;
create policy prescriptions_read on public.prescriptions for select
using (
professional_id in (select id from public.professionals where user_id = auth.uid())
or (status in ('signed','revoked') and patient_id in
(select id from public.patients where user_id = auth.uid()))
);
drop policy if exists prescriptions_write on public.prescriptions;
drop policy if exists prescription_items_read on public.prescription_items;
create policy prescription_items_read on public.prescription_items for select
using (prescription_id in (select id from public.prescriptions));
drop policy if exists prescription_audit_read on public.prescription_audit_events;
create policy prescription_audit_read on public.prescription_audit_events for select
using (prescription_id in (
select id from public.prescriptions
where professional_id in (select id from public.professionals where user_id = auth.uid())));
create or replace function public.guard_prescription_immutable()
returns trigger language plpgsql set search_path = public as $$
begin
if old.status in ('signed','revoked') then
if old.status = 'signed' and new.status = 'revoked'
and new.appointment_id = old.appointment_id
and new.professional_id = old.professional_id
and new.patient_id is not distinct from old.patient_id
and new.recipe_type = old.recipe_type
and new.clinical_notes is not distinct from old.clinical_notes
and new.cid_code is not distinct from old.cid_code
and new.content is not distinct from old.content
and new.verification_code is not distinct from old.verification_code
and new.pdf_sha256 is not distinct from old.pdf_sha256
and new.signature_provider is not distinct from old.signature_provider
and new.signed_at is not distinct from old.signed_at then
return new;
end if;
raise exception 'prescrição assinada é imutável; revogue e emita uma nova';
end if;
return new;
end;
$$;
drop trigger if exists prescriptions_immutable on public.prescriptions;
create trigger prescriptions_immutable before update on public.prescriptions
for each row execute function public.guard_prescription_immutable();
create or replace function public.guard_prescription_item_draft()
returns trigger language plpgsql set search_path = public as $$
declare
v_status text;
v_prescription_id uuid := case when tg_op = 'DELETE'
then old.prescription_id else new.prescription_id end;
begin
select status into v_status from public.prescriptions
where id = v_prescription_id;
if v_status is distinct from 'draft' then
raise exception 'itens só podem mudar em rascunho';
end if;
if tg_op = 'DELETE' then return old; end if;
return new;
end;
$$;
drop trigger if exists prescription_items_draft_only on public.prescription_items;
create trigger prescription_items_draft_only
before insert or update or delete on public.prescription_items
for each row execute function public.guard_prescription_item_draft();
create or replace function public.log_prescription_event(
p_prescription_id uuid, p_event_type text, p_metadata jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
insert into public.prescription_audit_events (prescription_id, actor_id, event_type, metadata)
values (p_prescription_id, auth.uid(), p_event_type, coalesce(p_metadata, '{}'::jsonb));
$$;
revoke all on function public.log_prescription_event(uuid, text, jsonb) from public, anon, authenticated;
create or replace function public.my_professional_id()
returns uuid language sql stable security definer set search_path = public as $$
select id from public.professionals
where user_id = auth.uid() and approved and status = 'approved';
$$;
revoke all on function public.my_professional_id() from public, anon, authenticated;
create or replace function public.normalize_search_text(p_text text)
returns text language sql immutable set search_path = public as $$
select lower(translate(coalesce(p_text, ''),
'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'));
$$;
create or replace function public.search_medications(p_query text, p_limit integer default 20)
returns table (id uuid, commercial_name text, active_ingredient text,
presentation text, recipe_type text, default_dosage_reference text)
language plpgsql stable security definer set search_path = public as $$
declare v_q text := public.normalize_search_text(trim(coalesce(p_query, '')));
begin
if public.my_professional_id() is null then raise exception 'somente profissional aprovado'; end if;
if length(v_q) < 2 then return; end if;
return query
select mc.id, mc.commercial_name, mc.active_ingredient, mc.presentation,
mc.recipe_type, mc.default_dosage_reference
from public.medications_catalog mc
where mc.is_active
and (mc.search_text like '%' || v_q || '%' or mc.search_text % v_q)
order by (mc.search_text like v_q || '%') desc,
similarity(mc.search_text, v_q) desc, mc.commercial_name
limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;
revoke all on function public.search_medications(text, integer) from public, anon;
grant execute on function public.search_medications(text, integer) to authenticated;
create or replace function public.create_prescription_draft(
p_appointment_id uuid, p_recipe_type text default 'simple'
) returns uuid language plpgsql security definer set search_path = public as $$
declare
v_professional_id uuid := public.my_professional_id();
v_apt public.appointments%rowtype;
v_id uuid;
begin
if v_professional_id is null then raise exception 'somente profissional aprovado pode prescrever'; end if;
if coalesce(p_recipe_type, 'simple') not in
('simple','antimicrobial','special_control','notification','exam_request','certificate') then
raise exception 'tipo de receituário inválido';
end if;
select * into v_apt from public.appointments where id = p_appointment_id for update;
if not found or v_apt.professional_id <> v_professional_id then
raise exception 'consulta não encontrada ou de outro profissional';
end if;
if v_apt.status not in ('in_progress','completed') then
raise exception 'prescrição só durante ou após a consulta';
end if;
select id into v_id from public.prescriptions
where appointment_id = p_appointment_id and professional_id = v_professional_id
and status = 'draft' order by created_at desc limit 1;
if v_id is not null then return v_id; end if;
insert into public.prescriptions
(appointment_id, professional_id, patient_id, recipe_type, status)
values (p_appointment_id, v_professional_id, v_apt.patient_id,
coalesce(p_recipe_type, 'simple'), 'draft')
returning id into v_id;
perform public.log_prescription_event(v_id, 'draft_created',
jsonb_build_object('recipe_type', coalesce(p_recipe_type, 'simple')));
return v_id;
end;
$$;
revoke all on function public.create_prescription_draft(uuid, text) from public, anon;
grant execute on function public.create_prescription_draft(uuid, text) to authenticated;
create or replace function public.get_prescription(p_prescription_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
select jsonb_build_object(
'id', pr.id, 'appointmentId', pr.appointment_id, 'status', pr.status,
'recipeType', pr.recipe_type, 'clinicalNotes', pr.clinical_notes,
'cidCode', pr.cid_code, 'content', pr.content, 'version', pr.version,
'verificationCode', pr.verification_code, 'pdfSha256', pr.pdf_sha256,
'signatureProvider', pr.signature_provider,
'signatureMetadata', pr.signature_metadata,
'createdAt', pr.created_at, 'signedAt', pr.signed_at,
'revokedAt', pr.revoked_at, 'revokedReason', pr.revoked_reason,
'patientName', pu.name, 'professionalName', du.name,
'council', prof.council, 'specialtyId', ap.specialty_id,
'appointmentStatus', ap.status,
'items', coalesce((select jsonb_agg(jsonb_build_object(
'id', it.id, 'itemKind', it.item_kind,
'catalogMedicationId', it.catalog_medication_id,
'freeText', it.free_text, 'name', it.name,
'activeIngredient', it.active_ingredient,
'presentation', it.presentation, 'dosageText', it.dosage_text,
'route', it.route, 'frequency', it.frequency,
'duration', it.duration, 'quantity', it.quantity,
'continuousUse', it.continuous_use, 'instructions', it.instructions,
'sortOrder', it.sort_order) order by it.sort_order, it.created_at)
from public.prescription_items it where it.prescription_id = pr.id), '[]'::jsonb)
) into v_result
from public.prescriptions pr
join public.appointments ap on ap.id = pr.appointment_id
join public.professionals prof on prof.id = pr.professional_id
join public.users du on du.id = prof.user_id
left join public.patients pa on pa.id = pr.patient_id
left join public.users pu on pu.id = pa.user_id
where pr.id = p_prescription_id
and (prof.user_id = auth.uid()
or (pr.status in ('signed','revoked') and pa.user_id = auth.uid()));
if v_result is null then raise exception 'prescrição não encontrada ou sem acesso'; end if;
return v_result;
end;
$$;
revoke all on function public.get_prescription(uuid) from public, anon;
grant execute on function public.get_prescription(uuid) to authenticated;
create or replace function public.list_my_prescriptions()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb) into v_result
from (
select pr.created_at, jsonb_build_object(
'id', pr.id, 'appointmentId', pr.appointment_id, 'status', pr.status,
'recipeType', pr.recipe_type, 'verificationCode', pr.verification_code,
'createdAt', pr.created_at, 'signedAt', pr.signed_at,
'revokedAt', pr.revoked_at, 'patientName', pu.name,
'professionalName', du.name, 'council', prof.council,
'itemsCount', (select count(*) from public.prescription_items it
where it.prescription_id = pr.id)) as row_data
from public.prescriptions pr
join public.professionals prof on prof.id = pr.professional_id
join public.users du on du.id = prof.user_id
left join public.patients pa on pa.id = pr.patient_id
left join public.users pu on pu.id = pa.user_id
where prof.user_id = auth.uid()
or (pr.status in ('signed','revoked') and pa.user_id = auth.uid())
) rows;
return v_result;
end;
$$;
revoke all on function public.list_my_prescriptions() from public, anon;
grant execute on function public.list_my_prescriptions() to authenticated;
create or replace function public.update_prescription_draft(
p_prescription_id uuid, p_version integer, p_recipe_type text,
p_clinical_notes text, p_cid_code text
) returns integer language plpgsql security definer set search_path = public as $$
declare v_version integer;
begin
update public.prescriptions pr
set recipe_type = coalesce(p_recipe_type, pr.recipe_type),
clinical_notes = nullif(trim(coalesce(p_clinical_notes, '')), ''),
cid_code = nullif(trim(coalesce(p_cid_code, '')), ''),
version = pr.version + 1, updated_at = now()
where pr.id = p_prescription_id and pr.status = 'draft'
and pr.version = p_version
and pr.professional_id = public.my_professional_id()
returning pr.version into v_version;
if v_version is null then
raise exception 'rascunho não encontrado, já assinado ou alterado em outra aba';
end if;
return v_version;
end;
$$;
revoke all on function public.update_prescription_draft(uuid, integer, text, text, text) from public, anon;
grant execute on function public.update_prescription_draft(uuid, integer, text, text, text) to authenticated;
create or replace function public.add_prescription_item(
p_prescription_id uuid, p_item_kind text, p_catalog_medication_id uuid,
p_free_text boolean, p_name text, p_active_ingredient text,
p_presentation text, p_dosage_text text, p_route text, p_frequency text,
p_duration text, p_quantity text, p_continuous_use boolean,
p_instructions text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
v_id uuid;
v_catalog public.medications_catalog%rowtype;
v_order integer;
begin
if not exists (select 1 from public.prescriptions pr
where pr.id = p_prescription_id and pr.status = 'draft'
and pr.professional_id = public.my_professional_id()) then
raise exception 'rascunho não encontrado ou já assinado';
end if;
if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'nome do item é obrigatório'; end if;
if length(trim(coalesce(p_dosage_text, ''))) < 2 then
raise exception 'posologia/orientação é obrigatória e deve ser revisada pelo médico';
end if;
if p_item_kind = 'medication' and not coalesce(p_free_text, false) then
select * into v_catalog from public.medications_catalog
where id = p_catalog_medication_id and is_active;
if not found then raise exception 'medicamento do catálogo não encontrado'; end if;
end if;
select coalesce(max(sort_order), 0) + 1 into v_order
from public.prescription_items where prescription_id = p_prescription_id;
insert into public.prescription_items (
prescription_id, item_kind, catalog_medication_id, free_text, name,
active_ingredient, presentation, dosage_text, route, frequency,
duration, quantity, continuous_use, instructions, sort_order)
values (
p_prescription_id, p_item_kind,
case when p_item_kind = 'medication' and not coalesce(p_free_text, false)
then p_catalog_medication_id end,
coalesce(p_free_text, false) or p_item_kind <> 'medication',
coalesce(v_catalog.commercial_name, trim(p_name)),
coalesce(v_catalog.active_ingredient, nullif(trim(coalesce(p_active_ingredient, '')), '')),
coalesce(v_catalog.presentation, nullif(trim(coalesce(p_presentation, '')), '')),
trim(p_dosage_text), nullif(trim(coalesce(p_route, '')), ''),
nullif(trim(coalesce(p_frequency, '')), ''),
nullif(trim(coalesce(p_duration, '')), ''),
nullif(trim(coalesce(p_quantity, '')), ''),
coalesce(p_continuous_use, false),
nullif(trim(coalesce(p_instructions, '')), ''), v_order)
returning id into v_id;
perform public.log_prescription_event(p_prescription_id,
case when coalesce(p_free_text, false) then 'free_text_added' else 'item_added' end,
jsonb_build_object('item_kind', p_item_kind));
return v_id;
end;
$$;
revoke all on function public.add_prescription_item(uuid, text, uuid, boolean, text, text, text, text, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.add_prescription_item(uuid, text, uuid, boolean, text, text, text, text, text, text, text, text, boolean, text) to authenticated;
create or replace function public.delete_prescription_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_prescription_id uuid;
begin
delete from public.prescription_items it
using public.prescriptions pr
where it.id = p_item_id and pr.id = it.prescription_id
and pr.status = 'draft'
and pr.professional_id = public.my_professional_id()
returning it.prescription_id into v_prescription_id;
if v_prescription_id is null then raise exception 'item não encontrado ou receita já assinada'; end if;
perform public.log_prescription_event(v_prescription_id, 'item_removed', '{}'::jsonb);
end;
$$;
revoke all on function public.delete_prescription_item(uuid) from public, anon;
grant execute on function public.delete_prescription_item(uuid) to authenticated;
create or replace function public.begin_sign_prescription(p_prescription_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
if not exists (select 1 from public.prescriptions pr
join public.professionals prof on prof.id = pr.professional_id
where pr.id = p_prescription_id
and pr.professional_id = public.my_professional_id()
and length(trim(coalesce(prof.council, ''))) >= 3) then
raise exception 'prescrição de outro profissional ou CRM/conselho não preenchido';
end if;
if not exists (select 1 from public.prescription_items
where prescription_id = p_prescription_id) then
raise exception 'adicione ao menos um item antes de assinar';
end if;
v_code := upper(substr(md5(gen_random_uuid()::text), 1, 10));
update public.prescriptions
set status = 'signing', verification_code = coalesce(verification_code, v_code),
updated_at = now()
where id = p_prescription_id and status = 'draft';
if not found then raise exception 'prescrição já assinada ou em assinatura'; end if;
perform public.log_prescription_event(p_prescription_id, 'sign_started', '{}'::jsonb);
return public.get_prescription(p_prescription_id);
end;
$$;
revoke all on function public.begin_sign_prescription(uuid) from public, anon;
grant execute on function public.begin_sign_prescription(uuid) to authenticated;
create or replace function public.complete_sign_prescription(
p_prescription_id uuid, p_pdf_sha256 text, p_signature_provider text,
p_signature_metadata jsonb, p_signed_at timestamptz default now()
) returns jsonb language plpgsql security definer set search_path = public as $$
begin
update public.prescriptions
set status = 'signed', signed_at = coalesce(p_signed_at, now()), pdf_sha256 = p_pdf_sha256,
signature_provider = p_signature_provider,
signature_metadata = coalesce(p_signature_metadata, '{}'::jsonb),
signature_ref = coalesce(signature_ref, p_signature_provider),
updated_at = now()
where id = p_prescription_id and status = 'signing'
and professional_id = public.my_professional_id();
if not found then raise exception 'assinatura não estava em andamento'; end if;
perform public.log_prescription_event(p_prescription_id, 'signed',
jsonb_build_object('provider', p_signature_provider));
return public.get_prescription(p_prescription_id);
end;
$$;
revoke all on function public.complete_sign_prescription(uuid, text, text, jsonb, timestamptz) from public, anon;
grant execute on function public.complete_sign_prescription(uuid, text, text, jsonb, timestamptz) to authenticated;
create or replace function public.fail_sign_prescription(
p_prescription_id uuid, p_reason text
) returns void language plpgsql security definer set search_path = public as $$
begin
update public.prescriptions set status = 'draft', updated_at = now()
where id = p_prescription_id and status = 'signing'
and professional_id = public.my_professional_id();
if found then
perform public.log_prescription_event(p_prescription_id, 'sign_failed',
jsonb_build_object('reason', left(coalesce(p_reason, ''), 200)));
end if;
end;
$$;
revoke all on function public.fail_sign_prescription(uuid, text) from public, anon;
grant execute on function public.fail_sign_prescription(uuid, text) to authenticated;
create or replace function public.revoke_prescription(
p_prescription_id uuid, p_reason text
) returns void language plpgsql security definer set search_path = public as $$
begin
if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'informe o motivo da revogação'; end if;
update public.prescriptions
set status = 'revoked', revoked_at = now(),
revoked_reason = trim(p_reason), updated_at = now()
where id = p_prescription_id and status = 'signed'
and professional_id = public.my_professional_id();
if not found then raise exception 'prescrição não encontrada ou não está assinada'; end if;
perform public.log_prescription_event(p_prescription_id, 'revoked',
jsonb_build_object('reason', left(trim(p_reason), 200)));
end;
$$;
revoke all on function public.revoke_prescription(uuid, text) from public, anon;
grant execute on function public.revoke_prescription(uuid, text) to authenticated;
create or replace function public.record_prescription_download(p_prescription_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
if exists (select 1 from public.prescriptions pr
left join public.professionals prof on prof.id = pr.professional_id
left join public.patients pa on pa.id = pr.patient_id
where pr.id = p_prescription_id and pr.status in ('signed','revoked')
and (prof.user_id = auth.uid() or pa.user_id = auth.uid())) then
perform public.log_prescription_event(p_prescription_id, 'downloaded', '{}'::jsonb);
end if;
end;
$$;
revoke all on function public.record_prescription_download(uuid) from public, anon;
grant execute on function public.record_prescription_download(uuid) to authenticated;
create or replace function public.verify_prescription(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
select jsonb_build_object(
'status', case when pr.status = 'revoked' then 'revoked' else 'valid' end,
'signedAt', pr.signed_at, 'revokedAt', pr.revoked_at,
'council', prof.council,
'pdfSha256Partial', left(coalesce(pr.pdf_sha256, ''), 12),
'patientInitials', (
select string_agg(left(part, 1), '.') || '.'
from unnest(string_to_array(trim(coalesce(pu.name, '')), ' ')) as part
where part <> '')
) into v_result
from public.prescriptions pr
join public.professionals prof on prof.id = pr.professional_id
left join public.patients pa on pa.id = pr.patient_id
left join public.users pu on pu.id = pa.user_id
where pr.verification_code = upper(trim(coalesce(p_code, '')))
and pr.status in ('signed','revoked');
if v_result is not null then
insert into public.prescription_audit_events (prescription_id, actor_id, event_type)
select id, null, 'verification_checked' from public.prescriptions
where verification_code = upper(trim(coalesce(p_code, '')));
end if;
return v_result;
end;
$$;
revoke all on function public.verify_prescription(text) from public;
grant execute on function public.verify_prescription(text) to anon, authenticated;
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'prescriptions'
and column_name in ('patient_id','recipe_type','status','verification_code',
'pdf_sha256','signature_provider','clinical_notes','cid_code','version','signed_at','revoked_at','revoked_reason')
order by column_name;
select proname from pg_proc where pronamespace = 'public'::regnamespace
and proname in ('search_medications','create_prescription_draft',
'get_prescription','list_my_prescriptions','update_prescription_draft',
'add_prescription_item','delete_prescription_item',
'begin_sign_prescription','complete_sign_prescription',
'fail_sign_prescription','revoke_prescription','verify_prescription')
order by proname;
