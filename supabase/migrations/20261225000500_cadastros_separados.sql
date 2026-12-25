-- Connect Med — cadastros separados de paciente e profissional.
-- Paciente nasce ativo, sem aprovação. Profissional nasce pendente e só
-- atende depois da aprovação administrativa. O cliente nunca cria admin,
-- nunca se aprova e não escolhe papel/status fora dessas duas opções.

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
  requested_specialty text := new.raw_user_meta_data ->> 'specialty_id';
  requested_council text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'council', '')), '');
  requested_category text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'category', '')), '');
  requested_council_type text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'council_type', '')), '');
  requested_council_number text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'council_number', '')), '');
  requested_council_state text := nullif(upper(trim(coalesce(new.raw_user_meta_data ->> 'council_state', ''))), '');
  requested_bio text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'bio', '')), '');
  requested_modalities text[] := array(
    select distinct modality
    from unnest(string_to_array(coalesce(new.raw_user_meta_data ->> 'modalities', 'video'), ',')) as modality
    where modality in ('video', 'chat')
  );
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
  if coalesce(array_length(requested_modalities, 1), 0) = 0 then
    requested_modalities := array['video'];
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
     and exists (select 1 from public.specialties s where s.id = requested_specialty and s.active) then
    insert into public.professionals (
      user_id, specialty_id, council, bio, price_cents, approved, online, status,
      category, council_type, council_number, council_state, modalities
    ) values (
      new.id, requested_specialty, requested_council,
      coalesce(requested_bio, 'Profissional recém-cadastrado no Connect Med.'),
      greatest(coalesce(requested_price, 0), 0), false, false, 'pending',
      requested_category, requested_council_type, requested_council_number,
      requested_council_state, requested_modalities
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
