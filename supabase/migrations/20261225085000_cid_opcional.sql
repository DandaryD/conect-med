-- Connect Med — CID opcional em receitas e prontuários (teste).
-- cid_code já era nullable; garante que nunca vire obrigatório e que
-- string vazia vire null. Prontuário (medical_records) não tem CID.
alter table public.prescriptions alter column cid_code drop not null;
update public.prescriptions set cid_code = null where trim(coalesce(cid_code, '')) = '';
select column_name, is_nullable from information_schema.columns
 where table_schema = 'public' and table_name = 'prescriptions' and column_name = 'cid_code';
