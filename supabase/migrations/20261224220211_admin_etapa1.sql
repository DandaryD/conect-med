-- Connect Med — Painel administrativo Etapa 1 (migration aditiva, idempotente)
-- Rodar no Supabase Dashboard → SQL Editor. Não apaga dados.
alter type public.appointment_status add value if not exists 'no_show';
alter table public.users add column if not exists status text not null default 'active' check (status in ('active','suspended','inactive'));
alter table public.users add column if not exists admin_role text check (admin_role in ('superadmin','operations','registration','finance','support','manager','technical'));
alter table public.professionals add column if not exists status text not null default 'pending'
  check (status in ('pending','in_review','correction_requested','approved','rejected','suspended','inactive'));
alter table public.professionals add column if not exists category text;
alter table public.professionals add column if not exists council_type text;
alter table public.professionals add column if not exists council_number text;
alter table public.professionals add column if not exists council_state text;
alter table public.professionals add column if not exists modalities text[] not null default '{video}';
alter table public.professionals add column if not exists review_note text;
update public.professionals set status = case when approved then 'approved' else status end;
alter table public.patients add column if not exists status text not null default 'active';
alter table public.appointments add column if not exists cancel_reason text;
alter table public.appointments add column if not exists duration_minutes integer;
alter table public.audit_logs add column if not exists justification text;
alter table public.audit_logs add column if not exists result text not null default 'ok';

create table if not exists public.professional_documents (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete cascade,
  kind text not null, storage_path text not null, -- bucket privado, nunca URL pública
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  verified_by uuid references public.users(id), verified_at timestamptz,
  created_at timestamptz not null default now());
create table if not exists public.professional_approvals (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete cascade,
  admin_id uuid references public.users(id), decision text not null
    check (decision in ('approved','rejected','correction_requested','suspended','reactivated')),
  justification text, registry_checked boolean not null default false,
  created_at timestamptz not null default now());
create table if not exists public.availability (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null, ends_at time not null, modality text not null default 'video',
  unique (professional_id, weekday, starts_at, modality));
create table if not exists public.schedule_blocks (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete cascade,
  starts_at timestamptz not null, ends_at timestamptz not null, reason text,
  check (ends_at > starts_at));
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  protocol text not null unique default ('SUP-' || upper(substr(md5(random()::text),1,8))),
  requester_id uuid not null references public.users(id),
  category text not null, subject text not null, description text not null,
  priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
  status text not null default 'open' check (status in ('open','in_progress','waiting_user','waiting_internal','resolved','closed')),
  assignee_id uuid references public.users(id), due_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid not null references public.users(id), body text not null,
  internal boolean not null default false, created_at timestamptz not null default now());
create index if not exists support_tickets_status_idx on public.support_tickets(status, priority, created_at desc);
create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);

alter table public.professional_documents enable row level security;
alter table public.professional_approvals enable row level security;
alter table public.availability enable row level security;
alter table public.schedule_blocks enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

-- Admin operacional NÃO acessa prontuário/receita: remove admin dessas policies.
drop policy if exists records_author on public.medical_records;
create policy records_author on public.medical_records for all
  using (professional_id in (select id from public.professionals where user_id = auth.uid()))
  with check (professional_id in (select id from public.professionals where user_id = auth.uid()));
drop policy if exists prescriptions_read on public.prescriptions;
create policy prescriptions_read on public.prescriptions for select using (
  professional_id in (select id from public.professionals where user_id = auth.uid())
  or appointment_id in (select a.id from public.appointments a join public.patients pa on pa.id=a.patient_id where pa.user_id=auth.uid()));

drop policy if exists prof_docs_admin on public.professional_documents;
create policy prof_docs_admin on public.professional_documents for all
  using (public.current_role()='admin' or professional_id in (select id from public.professionals where user_id=auth.uid()))
  with check (public.current_role()='admin' or professional_id in (select id from public.professionals where user_id=auth.uid()));
drop policy if exists prof_approvals_admin on public.professional_approvals;
create policy prof_approvals_admin on public.professional_approvals for all
  using (public.current_role()='admin') with check (public.current_role()='admin');
drop policy if exists availability_read on public.availability;
create policy availability_read on public.availability for select using (true);
drop policy if exists availability_write on public.availability;
create policy availability_write on public.availability for all
  using (public.current_role()='admin' or professional_id in (select id from public.professionals where user_id=auth.uid()))
  with check (public.current_role()='admin' or professional_id in (select id from public.professionals where user_id=auth.uid()));
drop policy if exists schedule_blocks_rw on public.schedule_blocks;
create policy schedule_blocks_rw on public.schedule_blocks for all
  using (public.current_role()='admin' or professional_id in (select id from public.professionals where user_id=auth.uid()))
  with check (public.current_role()='admin' or professional_id in (select id from public.professionals where user_id=auth.uid()));
drop policy if exists tickets_rw on public.support_tickets;
create policy tickets_rw on public.support_tickets for all
  using (public.current_role()='admin' or requester_id=auth.uid())
  with check (public.current_role()='admin' or requester_id=auth.uid());
drop policy if exists ticket_messages_rw on public.support_messages;
create policy ticket_messages_rw on public.support_messages for all
  using (public.current_role()='admin' or (internal=false and ticket_id in (select id from public.support_tickets where requester_id=auth.uid())))
  with check (author_id=auth.uid() and (public.current_role()='admin' or ticket_id in (select id from public.support_tickets where requester_id=auth.uid())));
drop policy if exists audit_insert_admin on public.audit_logs;
create policy audit_insert_admin on public.audit_logs for insert
  with check (public.current_role()='admin' and actor_id=auth.uid());
-- Prevenção de conflito de agenda do mesmo profissional
create unique index if not exists appointments_no_double_booking
  on public.appointments(professional_id, starts_at) where status <> 'cancelled';
