-- Connect Med - anexos da consulta em storage PRIVADO (painel do paciente).
-- Paciente envia foto de lesão, exame em PDF ou receita antiga durante a
-- consulta; só os participantes (paciente e profissional da consulta) leem.
-- Sem URL pública: download apenas por URL assinada temporária.
-- Idempotente; rodar inteira, de uma vez, no SQL Editor do conect-med.

-- Bucket privado (public=false), limite 10 MB, só foto/PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('consulta-anexos', 'consulta-anexos', false, 10485760,
  array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.consultation_attachments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  uploader_id uuid not null references public.users (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in
    ('image/jpeg','image/png','image/webp','application/pdf')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);
create index if not exists consultation_attachments_appointment_idx
  on public.consultation_attachments (appointment_id, created_at desc);

alter table public.consultation_attachments enable row level security;
revoke all on public.consultation_attachments from anon;
grant select, insert on public.consultation_attachments to authenticated;

-- Participante da consulta = paciente dono ou profissional responsável.
create or replace function public.is_appointment_participant(p_appointment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.appointments ap
    left join public.patients pa on pa.id = ap.patient_id
    left join public.professionals pr on pr.id = ap.professional_id
    where ap.id = p_appointment_id
      and (pa.user_id = auth.uid() or pr.user_id = auth.uid())
  );
$$;
revoke all on function public.is_appointment_participant(uuid) from public, anon;
grant execute on function public.is_appointment_participant(uuid) to authenticated;

drop policy if exists consultation_attachments_read on public.consultation_attachments;
create policy consultation_attachments_read on public.consultation_attachments
  for select using (public.is_appointment_participant(appointment_id));

drop policy if exists consultation_attachments_insert on public.consultation_attachments;
create policy consultation_attachments_insert on public.consultation_attachments
  for insert with check (
    uploader_id = auth.uid()
    and public.is_appointment_participant(appointment_id)
  );

-- Storage: caminho <consulta>/<usuário>/<arquivo>. Upload só na própria
-- pasta e sendo participante; leitura só participante da consulta do caminho.
drop policy if exists consulta_anexos_insert on storage.objects;
create policy consulta_anexos_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'consulta-anexos'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_appointment_participant(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists consulta_anexos_read on storage.objects;
create policy consulta_anexos_read on storage.objects
  for select to authenticated using (
    bucket_id = 'consulta-anexos'
    and public.is_appointment_participant(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists consulta_anexos_delete_own on storage.objects;
create policy consulta_anexos_delete_own on storage.objects
  for delete to authenticated using (
    bucket_id = 'consulta-anexos'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- Conferência final.
select id, public, file_size_limit from storage.buckets where id = 'consulta-anexos';
select policyname from pg_policies
where schemaname = 'public' and tablename = 'consultation_attachments'
order by policyname;
