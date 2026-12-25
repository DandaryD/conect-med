-- Connect Med — Superadministradora exclui paciente/médico sem histórico.
-- Com consulta/prontuário/prescrição/pagamento: recusa (suspender em vez de
-- apagar histórico clínico/financeiro). Auditoria append-only na transação.
create or replace function public.admin_delete_account(p_kind text,p_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path=public,audit as $$
declare v_user uuid; v_name text; v_email text; v_appts int;
begin
  perform public.admin_require('users:delete');
  if length(trim(coalesce(p_reason,'')))<3 then raise exception 'justificativa obrigatória para excluir'; end if;
  if p_kind='patient' then
    select pa.user_id,u.name,u.email into v_user,v_name,v_email
      from public.patients pa join public.users u on u.id=pa.user_id where pa.id=p_id;
    if v_user is null then raise exception 'paciente não encontrado'; end if;
    select count(*) into v_appts from public.appointments where patient_id=p_id;
  elsif p_kind='professional' then
    select pr.user_id,u.name,u.email into v_user,v_name,v_email
      from public.professionals pr join public.users u on u.id=pr.user_id where pr.id=p_id;
    if v_user is null then raise exception 'profissional não encontrado'; end if;
    select count(*) into v_appts from public.appointments where professional_id=p_id;
  else raise exception 'tipo inválido'; end if;
  if v_user=auth.uid() then raise exception 'não é possível excluir a própria conta administrativa'; end if;
  if v_appts>0 then
    raise exception 'exclusão bloqueada: existem % consulta(s) no histórico. Use Suspender para preservar prontuário, prescrições e financeiro.',v_appts;
  end if;
  perform public.admin_audit(p_kind||'.deleted',p_kind,p_id::text,p_reason,
    jsonb_build_object('name',v_name,'email',v_email,'appointments',0),
    jsonb_build_object('deleted',true));
  insert into public.audit_logs(actor_id,action,entity,entity_id,metadata,justification)
    values(auth.uid(),p_kind||'.deleted',p_kind,p_id::text,
      jsonb_build_object('name',v_name,'email',v_email),p_reason);
  -- FKs sem cascade que apontam para o usuário excluído.
  delete from public.support_messages where author_id=v_user;
  delete from public.support_tickets where requester_id=v_user;
  update public.support_tickets set assignee_id=null where assignee_id=v_user;
  update public.audit_logs set actor_id=null where actor_id=v_user and action<>p_kind||'.deleted';
  update public.professional_documents set verified_by=null where verified_by=v_user;
  update public.professional_approvals set admin_id=null where admin_id=v_user;
  -- Cascades: public.users, paciente/médico, consentimentos, perfil de
  -- saúde, exames (registros), plantão, ofertas, notificações e anexos.
  delete from auth.users where id=v_user;
  return jsonb_build_object('deleted',true,'kind',p_kind,'id',p_id);
end $$;
revoke all on function public.admin_delete_account(text,uuid,text) from public,anon;
grant execute on function public.admin_delete_account(text,uuid,text) to authenticated;
select proname from pg_proc where pronamespace='public'::regnamespace
  and proname='admin_delete_account';
