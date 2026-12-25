-- Connect Med — schema do Supabase (PostgreSQL) com Row Level Security.
-- Como usar: Supabase Dashboard → SQL Editor → cole e execute.
-- Depois preencha NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY /
-- SUPABASE_SERVICE_ROLE_KEY nas variáveis da Vercel (nunca no código).
-- Dados de saúde são sensíveis (LGPD): RLS ligado em todas as tabelas.

create extension if not exists pgcrypto;

-- Papéis do sistema
do $$ begin
  create type public.user_role as enum ('patient', 'professional', 'admin');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.appointment_status as enum ('scheduled', 'waiting', 'in_progress', 'completed', 'cancelled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.payment_status as enum ('pending', 'paid', 'failed', 'refunded');
exception when duplicate_object then null; end $$;

-- Usuários (espelha auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null unique,
  role public.user_role not null default 'patient',
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  birth_date date,
  cpf text unique,
  allergies text,
  created_at timestamptz not null default now()
);

create table if not exists public.specialties (
  id text primary key,               -- slug: 'clinica-geral'
  name text not null,
  icon text,
  description text,
  price_cents integer not null check (price_cents >= 0),
  active boolean not null default true
);

create table if not exists public.professionals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  specialty_id text not null references public.specialties (id),
  council text not null,             -- ex.: 'CRM-SP 182.441'
  bio text,
  price_cents integer not null check (price_cents >= 0),
  rating numeric(2,1) not null default 5.0,
  reviews integer not null default 0,
  approved boolean not null default false,  -- admin aprova antes de aparecer
  online boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id),
  professional_id uuid not null references public.professionals (id),
  specialty_id text not null references public.specialties (id),
  starts_at timestamptz not null,
  status public.appointment_status not null default 'scheduled',
  kind text not null default 'scheduled' check (kind in ('scheduled', 'urgent')),
  reason text,
  video_room text,                   -- sala LiveKit/Daily
  created_at timestamptz not null default now()
);
create index if not exists appointments_professional_idx on public.appointments (professional_id, starts_at);
create index if not exists appointments_patient_idx on public.appointments (patient_id, starts_at);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id),
  amount_cents integer not null check (amount_cents > 0),
  platform_fee_cents integer not null default 0,
  method text not null check (method in ('pix', 'card')),
  status public.payment_status not null default 'pending',
  provider text not null default 'mercado_pago',
  provider_ref text,                 -- preference/payment id do Mercado Pago
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.medical_records (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.appointments (id),
  professional_id uuid not null references public.professionals (id),
  notes text not null,               -- evolução/prontuário (sigiloso)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id),
  professional_id uuid not null references public.professionals (id),
  content text not null,
  signature_ref text,                -- assinatura digital (ICP-Brasil) em produção
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  title text not null,
  body text not null,
  href text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, read, created_at desc);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users (id),
  action text not null,              -- ex.: 'professional.approved', 'record.viewed'
  entity text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
alter table public.users enable row level security;
alter table public.patients enable row level security;
alter table public.specialties enable row level security;
alter table public.professionals enable row level security;
alter table public.appointments enable row level security;
alter table public.payments enable row level security;
alter table public.medical_records enable row level security;
alter table public.prescriptions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Helper: papel do usuário logado
create or replace function public.current_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.users where id = auth.uid();
$$;

-- Catálogo público de leitura
drop policy if exists specialties_read on public.specialties;
create policy specialties_read on public.specialties for select using (active);
drop policy if exists professionals_read_approved on public.professionals;
create policy professionals_read_approved on public.professionals
  for select using (approved or user_id = auth.uid() or public.current_role() = 'admin');

-- Cada usuário vê/edita o próprio perfil; admin vê todos
drop policy if exists users_self on public.users;
create policy users_self on public.users
  for all using (id = auth.uid() or public.current_role() = 'admin')
  with check (id = auth.uid() or public.current_role() = 'admin');
drop policy if exists patients_self on public.patients;
create policy patients_self on public.patients
  for all using (user_id = auth.uid() or public.current_role() = 'admin')
  with check (user_id = auth.uid() or public.current_role() = 'admin');
drop policy if exists professionals_self_update on public.professionals;
create policy professionals_self_update on public.professionals
  for update using (user_id = auth.uid() or public.current_role() = 'admin')
  with check (user_id = auth.uid() or public.current_role() = 'admin');

-- Consultas: paciente e profissional envolvidos (+ admin)
drop policy if exists appointments_participants on public.appointments;
create policy appointments_participants on public.appointments
  for all using (
    public.current_role() = 'admin'
    or patient_id in (select id from public.patients where user_id = auth.uid())
    or professional_id in (select id from public.professionals where user_id = auth.uid())
  )
  with check (
    public.current_role() = 'admin'
    or patient_id in (select id from public.patients where user_id = auth.uid())
    or professional_id in (select id from public.professionals where user_id = auth.uid())
  );

-- Pagamentos: visíveis aos participantes da consulta; escrita só via service role (webhook)
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments
  for select using (
    public.current_role() = 'admin'
    or appointment_id in (
      select a.id from public.appointments a
      left join public.patients pa on pa.id = a.patient_id
      left join public.professionals pr on pr.id = a.professional_id
      where pa.user_id = auth.uid() or pr.user_id = auth.uid()
    )
  );

-- Prontuário: só o profissional autor (+ admin). Paciente NÃO lê evolução.
drop policy if exists records_author on public.medical_records;
create policy records_author on public.medical_records
  for all using (
    public.current_role() = 'admin'
    or professional_id in (select id from public.professionals where user_id = auth.uid())
  )
  with check (professional_id in (select id from public.professionals where user_id = auth.uid()));

-- Receita: profissional autor escreve; paciente da consulta lê
drop policy if exists prescriptions_read on public.prescriptions;
create policy prescriptions_read on public.prescriptions
  for select using (
    public.current_role() = 'admin'
    or professional_id in (select id from public.professionals where user_id = auth.uid())
    or appointment_id in (
      select a.id from public.appointments a
      join public.patients pa on pa.id = a.patient_id where pa.user_id = auth.uid()
    )
  );
drop policy if exists prescriptions_write on public.prescriptions;
create policy prescriptions_write on public.prescriptions
  for insert with check (professional_id in (select id from public.professionals where user_id = auth.uid()));

-- Notificações: só as próprias
drop policy if exists notifications_self on public.notifications;
create policy notifications_self on public.notifications
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Auditoria: só admin lê; escrita via service role
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs
  for select using (public.current_role() = 'admin');

-- Seed das especialidades (mesmo catálogo do modo demo)
insert into public.specialties (id, name, icon, description, price_cents) values
  ('clinica-geral','Clínica Geral','stethoscope','Avaliação completa e encaminhamentos.',8900),
  ('pediatria','Pediatria','child','Saúde de bebês, crianças e adolescentes.',9900),
  ('psicologia','Psicologia','brain','Terapia online sigilosa.',11900),
  ('psiquiatria','Psiquiatria','chat','Saúde mental e sono.',17900),
  ('dermatologia','Dermatologia','sparkles','Pele, cabelo e unhas.',13900),
  ('ginecologia','Ginecologia','flower','Saúde da mulher.',14900),
  ('cardiologia','Cardiologia','heart','Prevenção cardiovascular.',16900),
  ('nutricao','Nutrição','leaf','Plano alimentar personalizado.',9900),
  ('ortopedia','Ortopedia','bone','Dores articulares e coluna.',14900),
  ('endocrinologia','Endocrinologia','scale','Diabetes, tireoide e metabolismo.',15900),
  ('oftalmologia','Oftalmologia','eye','Visão e triagem ocular.',13900),
  ('fisioterapia','Fisioterapia','activity','Reabilitação guiada em casa.',8900)
on conflict (id) do nothing;
