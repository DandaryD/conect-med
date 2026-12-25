-- Connect Med — correção do cadastro de paciente.
-- Causa: validate_patient_signup() declarava variável "cpf" e fazia
-- "where cpf=cpf" em public.patients. No PL/pgSQL isso é referência
-- ambígua (coluna x variável) e o Supabase Auth recusava todo cadastro
-- novo de paciente com "Database error saving new user" (500).
-- Correção: variável v_cpf e coluna qualificada p.cpf. Idempotente.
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
select proname from pg_proc where pronamespace='public'::regnamespace
  and proname='validate_patient_signup';
