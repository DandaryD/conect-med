-- Backoffice separado: schemas audit/editorial no mesmo Postgres.
-- Sem Express/Socket/Redis/pgvector/planos: arquitetura real Next+Supabase.
-- Analytics: sem réplica no plano gratuito; RPCs agregadas com limite.
-- Exemplo futuro (não executar sem decisão): create role admin_analytics_ro login;
create schema if not exists audit;
create schema if not exists editorial;
revoke all on schema audit, editorial from public, anon, authenticated;

create table if not exists audit.admin_events(
 id bigint generated always as identity primary key,
 actor_id uuid, actor_role text not null, action text not null,
 resource_type text not null, resource_id text, reason text,
 before_state jsonb, after_state jsonb, ip_address text, user_agent text,
 request_id text, created_at timestamptz not null default now());
create or replace function audit.reject_mutation() returns trigger
language plpgsql as $$ begin raise exception 'audit.admin_events é append-only'; end $$;
drop trigger if exists admin_events_append_only on audit.admin_events;
create trigger admin_events_append_only before update or delete on audit.admin_events
 for each row execute function audit.reject_mutation();

create table if not exists editorial.articles(
 id uuid primary key default gen_random_uuid(), title text not null,
 category text not null default 'geral', specialty_id text,
 body text not null default '', status text not null default 'DRAFT'
  check(status in('DRAFT','CLINICAL_REVIEW','CHANGES_REQUESTED','APPROVED','PUBLISHED','ARCHIVED')),
 version integer not null default 1, published_version integer,
 rag_sync_status text not null default 'PENDING' check(rag_sync_status in('PENDING','SYNCED','FAILED')),
 created_by uuid, approved_by uuid, approved_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists editorial.revisions(
 id bigint generated always as identity primary key,
 article_id uuid not null references editorial.articles(id) on delete cascade,
 version integer not null, title text not null, body text not null,
 status text not null, actor_id uuid, created_at timestamptz not null default now());
create table if not exists editorial.review_comments(
 id bigint generated always as identity primary key,
 article_id uuid not null references editorial.articles(id) on delete cascade,
 actor_id uuid, comment text not null, created_at timestamptz not null default now());
revoke all on all tables in schema audit, editorial from public, anon, authenticated;

create or replace function public.admin_backoffice_role() returns text
language sql stable security definer set search_path=public as $$
 select case coalesce(admin_role,'superadmin')
  when 'superadmin' then 'SUPER_ADMIN' when 'finance' then 'FINANCE_ANALYST'
  when 'MEDICAL_REVIEWER' then 'MEDICAL_REVIEWER' when 'CONTENT_EDITOR' then 'CONTENT_EDITOR'
  else 'OPS_SUPPORT' end
 from public.users where id=auth.uid() and role='admin' and status='active' $$;
create or replace function public.admin_require(p_perm text) returns text
language plpgsql stable security definer set search_path=public as $$
declare v_role text:=public.admin_backoffice_role(); v_ok boolean;
begin
 if v_role is null then raise exception 'sem acesso administrativo'; end if;
 v_ok:=v_role='SUPER_ADMIN' or (v_role='OPS_SUPPORT' and p_perm in('ops:read','users:read','catalog:read','prescriptions:read'))
  or (v_role='MEDICAL_REVIEWER' and p_perm in('editorial:read','editorial:approve','catalog:read'))
  or (v_role='CONTENT_EDITOR' and p_perm in('editorial:read','editorial:write','catalog:read'))
  or (v_role='FINANCE_ANALYST' and p_perm in('finance:read','audit:read'));
 if not v_ok then raise exception 'permissão negada: %',p_perm; end if;
 return v_role;
end $$;
create or replace function public.admin_audit(p_action text,p_type text,p_id text,p_reason text,p_before jsonb,p_after jsonb)
returns void language plpgsql security definer set search_path=public,audit as $$
begin insert into audit.admin_events(actor_id,actor_role,action,resource_type,resource_id,reason,before_state,after_state)
 values(auth.uid(),public.admin_backoffice_role(),p_action,p_type,p_id,nullif(p_reason,''),
  p_before - 'password' - 'token' - 'secret', p_after - 'password' - 'token' - 'secret'); end $$;
revoke all on function public.admin_backoffice_role(),public.admin_require(text),public.admin_audit(text,text,text,text,jsonb,jsonb) from public,anon,authenticated;

create or replace function public.admin_ops_snapshot(p_limit int default 25,p_offset int default 0,p_query text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public.admin_require('ops:read');
 return jsonb_build_object(
  'onCall',(select count(*) from public.doctor_shifts where is_on_call and not is_busy and last_heartbeat>now()-interval '90 seconds'),
  'waiting',(select count(*) from public.appointments where kind='urgent' and status='waiting'),
  'activeOffers',(select count(*) from public.consultation_offers where status='pending'),
  'recentTimeouts',(select count(*) from public.consultation_offers where status='expired' and responded_at>now()-interval '1 hour'),
  'recentRejects',(select count(*) from public.consultation_offers where status='rejected' and responded_at>now()-interval '1 hour'));
end $$;
create or replace function public.admin_audit_list(p_limit int default 25,p_offset int default 0,p_query text default '')
returns jsonb language plpgsql security definer set search_path=public,audit as $$
begin perform public.admin_require('audit:read');
 return coalesce((select jsonb_agg(to_jsonb(x)) from(
  select id,actor_id,actor_role,action,resource_type,resource_id,reason,before_state,after_state,created_at
  from audit.admin_events where p_query='' or action ilike '%'||p_query||'%'
  order by id desc limit least(p_limit,100) offset greatest(p_offset,0))x),'[]'::jsonb);
end $$;
create or replace function public.admin_catalog_list(p_limit int default 25,p_offset int default 0,p_query text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public.admin_require('catalog:read');
 return coalesce((select jsonb_agg(to_jsonb(x)) from(
  select id,anvisa_registry,commercial_name,active_ingredient,presentation,recipe_type,is_active
  from public.medications_catalog where p_query='' or search_text ilike '%'||lower(p_query)||'%'
  order by commercial_name limit least(p_limit,100) offset greatest(p_offset,0))x),'[]'::jsonb);
end $$;
create or replace function public.admin_prescription_metadata(p_limit int default 25,p_offset int default 0,p_query text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
begin perform public.admin_require('prescriptions:read');
 return coalesce((select jsonb_agg(to_jsonb(x)) from(
  select id,status,recipe_type,signature_provider,signed_at,revoked_at,created_at
  from public.prescriptions order by created_at desc
  limit least(p_limit,100) offset greatest(p_offset,0))x),'[]'::jsonb);
end $$;
create or replace function public.admin_editorial_list(p_limit int default 25,p_offset int default 0,p_query text default '')
returns jsonb language plpgsql security definer set search_path=public,editorial as $$
begin perform public.admin_require('editorial:read');
 return coalesce((select jsonb_agg(to_jsonb(x)) from(
  select id,title,category,specialty_id,status,version,published_version,rag_sync_status,updated_at
  from editorial.articles where p_query='' or title ilike '%'||p_query||'%'
  order by updated_at desc limit least(p_limit,100) offset greatest(p_offset,0))x),'[]'::jsonb);
end $$;
create or replace function public.admin_editorial_upsert(p_id uuid,p_title text,p_category text,p_specialty_id text,p_body text,p_reason text)
returns uuid language plpgsql security definer set search_path=public,editorial as $$
declare v_id uuid; v_before jsonb;
begin perform public.admin_require('editorial:write');
 if length(trim(p_title))<3 then raise exception 'título obrigatório'; end if;
 if p_id is null then
  insert into editorial.articles(title,category,specialty_id,body,created_by)
  values(trim(p_title),p_category,p_specialty_id,p_body,auth.uid()) returning id into v_id;
 else
  select to_jsonb(a)-'body' into v_before from editorial.articles a where id=p_id and status in('DRAFT','CHANGES_REQUESTED');
  if v_before is null then raise exception 'artigo não editável neste estado'; end if;
  update editorial.articles set title=trim(p_title),category=p_category,specialty_id=p_specialty_id,
   body=p_body,version=version+1,updated_at=now() where id=p_id returning id into v_id;
 end if;
 insert into editorial.revisions(article_id,version,title,body,status,actor_id)
  select id,version,title,body,status,auth.uid() from editorial.articles where id=v_id;
 perform public.admin_audit('editorial.upsert','editorial_article',v_id::text,p_reason,v_before,
  jsonb_build_object('title',p_title,'category',p_category));
 return v_id;
end $$;
create or replace function public.admin_editorial_transition(p_id uuid,p_to text,p_reason text)
returns void language plpgsql security definer set search_path=public,editorial as $$
declare v_from text; v_ok boolean;
begin
 perform public.admin_require(case when p_to='APPROVED' then 'editorial:approve' else 'editorial:write' end);
 select status into v_from from editorial.articles where id=p_id for update;
 v_ok:=(v_from='DRAFT' and p_to in('CLINICAL_REVIEW','ARCHIVED'))
  or(v_from='CLINICAL_REVIEW' and p_to in('CHANGES_REQUESTED','APPROVED'))
  or(v_from='CHANGES_REQUESTED' and p_to in('CLINICAL_REVIEW','ARCHIVED'))
  or(v_from='APPROVED' and p_to in('PUBLISHED','ARCHIVED'))
  or(v_from='PUBLISHED' and p_to='ARCHIVED');
 if not coalesce(v_ok,false) then raise exception 'transição inválida % -> %',v_from,p_to; end if;
 update editorial.articles set status=p_to,updated_at=now(),
  approved_by=case when p_to='APPROVED' then auth.uid() else approved_by end,
  approved_at=case when p_to='APPROVED' then now() else approved_at end,
  published_version=case when p_to='PUBLISHED' then version else published_version end,
  rag_sync_status=case when p_to='PUBLISHED' then 'PENDING' else rag_sync_status end
 where id=p_id;
 if nullif(trim(p_reason),'') is not null then
  insert into editorial.review_comments(article_id,actor_id,comment) values(p_id,auth.uid(),trim(p_reason));
 end if;
 perform public.admin_audit('editorial.transition','editorial_article',p_id::text,p_reason,
  jsonb_build_object('status',v_from),jsonb_build_object('status',p_to));
end $$;
revoke all on function public.admin_ops_snapshot(int,int,text),public.admin_audit_list(int,int,text),
 public.admin_catalog_list(int,int,text),public.admin_prescription_metadata(int,int,text),
 public.admin_editorial_list(int,int,text),public.admin_editorial_upsert(uuid,text,text,text,text,text),
 public.admin_editorial_transition(uuid,text,text) from public,anon;
grant execute on function public.admin_ops_snapshot(int,int,text),public.admin_audit_list(int,int,text),
 public.admin_catalog_list(int,int,text),public.admin_prescription_metadata(int,int,text),
 public.admin_editorial_list(int,int,text),public.admin_editorial_upsert(uuid,text,text,text,text,text),
 public.admin_editorial_transition(uuid,text,text) to authenticated;
select proname from pg_proc where pronamespace='public'::regnamespace
 and proname like 'admin_%' order by proname;
