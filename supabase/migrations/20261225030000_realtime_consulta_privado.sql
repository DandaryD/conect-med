-- Canal privado de sinalização da videochamada (WebRTC) e do chat da consulta.
-- Tópico: 'consulta:<appointment_id>'. Só paciente e profissional da consulta
-- (conferidos pelo auth.uid()) podem ler/escrever broadcast e presence.
-- A mídia não passa por aqui: só SDP, ICE, chat e avisos de entrada/saída.

create or replace function public.is_consultation_participant(topic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.appointments a
    left join public.patients pa on pa.id = a.patient_id
    left join public.professionals pr on pr.id = a.professional_id
    where 'consulta:' || a.id::text = topic
      and (pa.user_id = auth.uid() or pr.user_id = auth.uid())
  );
$$;

drop policy if exists "consulta participantes leem realtime" on realtime.messages;
create policy "consulta participantes leem realtime"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.is_consultation_participant(realtime.topic())
  );

drop policy if exists "consulta participantes escrevem realtime" on realtime.messages;
create policy "consulta participantes escrevem realtime"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.is_consultation_participant(realtime.topic())
  );
