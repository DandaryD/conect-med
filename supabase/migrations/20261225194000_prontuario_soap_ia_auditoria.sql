-- Migration: Prontuário Eletrônico SOAP (append-only) + Consentimento LGPD/CFM
-- Inspirado nos requisitos de guarda imutável da Resolução CFM 2.314/2022 e LGPD.

create table if not exists public.prontuario_evolucoes (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete restrict,
  patient_id uuid references public.patients(id) on delete restrict,
  professional_id uuid references public.users(id) on delete restrict,
  cid10 text not null default '',
  subjetivo text not null default '',
  objetivo text not null default '',
  avaliacao text not null default '',
  plano text not null default '',
  gerado_por_ia boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_prontuario_evolucoes_appointment
  on public.prontuario_evolucoes (appointment_id, created_at desc);

create index if not exists idx_prontuario_evolucoes_patient
  on public.prontuario_evolucoes (patient_id, created_at desc);

-- Garantia append-only: evoluções clínicas salvas não podem ser sobrescritas nem apagadas.
create or replace function public.prevent_prontuario_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Evoluções clínicas do prontuário são imutáveis (append-only). Registre um novo adendo.';
end;
$$;

drop trigger if exists trg_prontuario_evolucoes_immutable on public.prontuario_evolucoes;
create trigger trg_prontuario_evolucoes_immutable
before update or delete on public.prontuario_evolucoes
for each row execute function public.prevent_prontuario_mutation();

alter table public.prontuario_evolucoes enable row level security;

drop policy if exists prontuario_evolucoes_select on public.prontuario_evolucoes;
create policy prontuario_evolucoes_select on public.prontuario_evolucoes
for select using (
  auth.uid() = professional_id
  or exists (
    select 1 from public.patients p
    where p.id = patient_id and p.user_id = auth.uid()
  )
);

drop policy if exists prontuario_evolucoes_insert on public.prontuario_evolucoes;
create policy prontuario_evolucoes_insert on public.prontuario_evolucoes
for insert with check (
  auth.uid() = professional_id
);

-- Registro formal de consentimento do paciente antes da teleconsulta (LGPD / CFM).
create table if not exists public.teleconsulta_consentimentos (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  patient_id uuid not null references public.users(id) on delete cascade,
  termo_versao text not null default 'v1.0-lgpd-cfm',
  aceito_em timestamptz not null default now(),
  unique (appointment_id, patient_id, termo_versao)
);

alter table public.teleconsulta_consentimentos enable row level security;

drop policy if exists teleconsulta_consentimentos_select on public.teleconsulta_consentimentos;
create policy teleconsulta_consentimentos_select on public.teleconsulta_consentimentos
for select using (auth.uid() = patient_id);

drop policy if exists teleconsulta_consentimentos_insert on public.teleconsulta_consentimentos;
create policy teleconsulta_consentimentos_insert on public.teleconsulta_consentimentos
for insert with check (auth.uid() = patient_id);
