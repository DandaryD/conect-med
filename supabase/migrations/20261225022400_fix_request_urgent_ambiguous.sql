-- Connect Med — correção do erro ao clicar "Realizar consulta agora":
--   column reference "payment_status" is ambiguous
-- Causa: request_urgent_consultation retorna TABLE (..., payment_status,
-- amount_cents) e a checagem de busca em andamento referenciava a coluna
-- payment_status de appointments sem qualificar — o Postgres não sabia se
-- era a coluna ou a variável de saída da função. Correção: qualificar
-- todas as colunas da consulta com o alias ap. Migration idempotente;
-- rodar no SQL Editor do projeto conect-med.

create or replace function public.request_urgent_consultation(
  p_specialty_id text, p_reason text, p_method text
) returns table (appointment_id uuid, payment_status text, amount_cents integer)
language plpgsql security definer set search_path = public as $$
declare
  v_patient_id uuid;
  v_amount integer;
  v_waived boolean := false;
  v_id uuid;
begin
  if public.current_role() <> 'patient' then raise exception 'somente paciente pode pedir consulta agora'; end if;
  if coalesce(p_method, 'pix') not in ('pix','card') then raise exception 'forma de pagamento inválida'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'descreva o que você está sentindo'; end if;
  select pa.id into v_patient_id from public.patients pa
   where pa.user_id = auth.uid() and pa.status = 'active';
  if v_patient_id is null then raise exception 'cadastro de paciente não encontrado'; end if;
  select sp.price_cents into v_amount from public.specialties sp
   where sp.id = p_specialty_id and sp.active;
  if v_amount is null then raise exception 'especialidade indisponível'; end if;
  select lower(trim(us.email)) = 'sudosuddry@gmail.com' into v_waived
    from public.users us where us.id = auth.uid();
  v_waived := coalesce(v_waived, false);

  perform public.sweep_dispatch();
  -- Colunas qualificadas (ap.*): payment_status/amount_cents também são
  -- nomes das variáveis de saída desta função.
  if exists (select 1 from public.appointments ap
              where ap.patient_id = v_patient_id and ap.kind = 'urgent'
                and ap.status = 'waiting'
                and ap.payment_status in ('pending','paid','waived')) then
    raise exception 'você já tem uma busca de consulta agora em andamento';
  end if;

  insert into public.appointments (
    patient_id, professional_id, specialty_id, starts_at, status, kind,
    reason, duration_minutes, payment_status, amount_cents, expires_at,
    search_expires_at)
  values (
    v_patient_id, null, p_specialty_id, now(), 'waiting', 'urgent',
    left(trim(p_reason), 500), 30,
    case when v_waived then 'waived' else 'pending' end,
    case when v_waived then 0 else v_amount end,
    case when v_waived then null else now() + interval '30 minutes' end,
    case when v_waived then now() + interval '300 seconds' end)
  returning id into v_id;
  if not v_waived then
    insert into public.payments (appointment_id, amount_cents, method, status, provider)
    values (v_id, greatest(v_amount, 1), coalesce(p_method, 'pix'), 'pending', 'mercado_pago');
  end if;
  perform public.log_dispatch_event(v_id, null, 'requested',
    jsonb_build_object('specialty', p_specialty_id,
                       'payment_status', case when v_waived then 'waived' else 'pending' end));
  -- Teste liberado já entra na fila; pago entra quando o webhook confirmar
  -- (o polling do paciente chama sweep_dispatch e despacha).
  if v_waived then perform public.dispatch_next_doctor(v_id); end if;
  return query select v_id,
    case when v_waived then 'waived' else 'pending' end,
    case when v_waived then 0 else v_amount end;
end;
$$;
revoke all on function public.request_urgent_consultation(text, text, text) from public, anon;
grant execute on function public.request_urgent_consultation(text, text, text) to authenticated;

-- Conferência: a função existe com a assinatura esperada.
select proname from pg_proc where pronamespace = 'public'::regnamespace
  and proname = 'request_urgent_consultation';
