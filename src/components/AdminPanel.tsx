"use client";
// Painel administrativo Connect Med — Etapa 1.
// Fonte de dados: SOMENTE linhas reais das tabelas do Supabase (RLS).
// Nunca exibe prontuário, prescrição ou conteúdo clínico.
import { useEffect, useMemo, useState } from "react";
import Icon from "@/components/Icon";
import { professionalSpecialtyNames, specialtyById } from "@/lib/data";
import { emptyState, useAppState } from "@/lib/store";
import { mapRemoteAdmin, type RemoteAdminRows } from "@/lib/admin-data";
import type { AppState } from "@/lib/types";
import { getSupabase } from "@/lib/supabase";
import { ADMIN_ROLE_LABEL, PERMISSIONS, adminRoleOf, can, dailySeries, maskCpf, overviewMetrics, setProfessionalStatusRemote, deleteAccountRemote, type Period } from "@/lib/admin";
import { formatBRL, formatDateBR, uid, STATUS_LABEL } from "@/lib/utils";
import type { Professional, ProfessionalStatus, TicketStatus } from "@/lib/types";
import ProfileSidebar from "@/components/ProfileSidebar";
import BackofficePanel from "@/components/BackofficePanel";

const SECTIONS = [
  ["overview", "Visão geral", "home"], ["professionals", "Médicos", "stethoscope"], ["approvals", "Aprovação de médicos", "inbox"],
  ["patients", "Pacientes", "users"], ["appointments", "Consultas e agenda", "calendar"], ["availability", "Disponibilidade", "clock"],
  ["support", "Central de suporte", "headset"], ["audit", "Auditoria", "file"], ["staff", "Superadministradora", "key"],
  ["settings", "Configurações", "settings"], ["ops", "Operação ao vivo", "activity"], ["editorial", "Conteúdo clínico", "file"], ["catalog", "Catálogo Anvisa", "pill"], ["prescriptions", "Prescrições (metadados)", "file"], ["backoffice-audit", "Auditoria backoffice", "key"],
] as const;
type Section = (typeof SECTIONS)[number][0];
const PROF_STATUS: Record<string, string> = { pending: "Pendente", in_review: "Em análise", correction_requested: "Correção solicitada", approved: "Ativo", rejected: "Reprovado", suspended: "Suspenso", inactive: "Inativo" };
const TICKET_STATUS: Record<TicketStatus, string> = { open: "Aberto", in_progress: "Em atendimento", waiting_user: "Aguardando usuário", waiting_internal: "Aguardando setor interno", resolved: "Resolvido", closed: "Encerrado" };

export default function AdminPanel() {
  const session = useAppState();
  // Produção: estado montado só das tabelas reais. Começa vazio
  // e, se a leitura falhar, continua vazio com o erro no banner.
  const [remoteData, setRemoteData] = useState<Omit<AppState, "user" | "notifications"> | null>(null);
  const [remoteError, setRemoteError] = useState("");
  const [remoteLoading, setRemoteLoading] = useState(true);
  const state: AppState = useMemo(() => ({ ...emptyState(), ...(remoteData ?? {}), user: session.user, notifications: [] }), [remoteData, session]);
  // Mutação no estado exibido (a persistência real é feita nas chamadas ao Supabase).
  function patchState(fn: (s: AppState) => AppState) {
    setRemoteData((prev) => {
      const next = fn({ ...emptyState(), ...(prev ?? {}), user: session.user, notifications: [] });
      const rest = { professionals: next.professionals, patients: next.patients,
        appointments: next.appointments, payments: next.payments, tickets: next.tickets, audit: next.audit };
      return rest;
    });
  }
  const [section, setSection] = useState<Section>("overview");
  const [period, setPeriod] = useState<Period>("30d");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [query, setQuery] = useState(""); const [feedback, setFeedback] = useState("");
  const role = adminRoleOf(state.user);
  const metrics = useMemo(() => overviewMetrics(state, period, from, to), [state, period, from, to]);
  const today = new Date().toISOString().slice(0, 10);

  // Com Supabase: carrega as linhas reais (RLS decide o que o admin enxerga).
  useEffect(() => {
    const sb = getSupabase(); if (!sb || session.user?.role !== "admin") return;
    (async () => {
      setRemoteLoading(true);
      const tables = ["users", "professionals", "patients", "appointments", "payments",
        "support_tickets", "support_messages", "audit_logs"] as const;
      const rows: RemoteAdminRows = {}; const errors: string[] = [];
      await Promise.all(tables.map(async (t) => {
        const { data, error } = await sb.from(t).select("*").order("created_at", { ascending: false }).limit(500);
        if (error) errors.push(`${t}: ${error.message || error.code || "sem acesso (RLS)"}`);
        else rows[t] = data ?? [];
      }));
      setRemoteData(mapRemoteAdmin(rows));
      setRemoteError(errors.join(" · "));
      setRemoteLoading(false);
    })();
  }, [session.user?.role]);

  function audit(action: string, entity: string, entityId: string, justification = "") {
    const entry = { id: uid("aud"), actor: state.user?.email ?? "admin", action, entity, entityId, justification, result: "ok", createdAt: new Date().toISOString() };
    patchState((s) => ({ ...s, audit: [entry, ...s.audit] }));
    const sb = getSupabase();
    if (sb && state.user) void sb.from("audit_logs").insert({ actor_id: state.user.id, action, entity, entity_id: entityId, metadata: { justification } });
  }
  function done(msg: string) { setFeedback(msg); }

  async function setProfessional(p: Professional, status: ProfessionalStatus) {
    const justification = status === "approved" ? "" : window.prompt("Justificativa (registrada na auditoria):") ?? "";
    if (status !== "approved" && !justification) return;
    if (status === "suspended") {
      const future = state.appointments.filter((a) => a.professionalId === p.id && a.date >= today && a.status === "scheduled");
      if (future.length && !window.confirm(`${future.length} consulta(s) futura(s) serão afetadas. Suspender mesmo assim? Reagende/cancele na agenda.`)) return;
    }
    const sb = getSupabase();
    if (sb) {
      const result = await setProfessionalStatusRemote(sb as never, p.id, status, justification);
      if (!result.ok) { setFeedback(`Não foi possível ${status === "approved" ? "aprovar" : "salvar"}: ${result.error}`); return; }
    }
    patchState((s) => ({ ...s, professionals: s.professionals.map((x) => x.id === p.id ? { ...x, status, approved: status === "approved", reviewNote: justification } : x) }));
    audit(`professional.${status}`, "professional", p.id, justification);
    done(`${p.name}: ${PROF_STATUS[status]}.`);
  }

  async function deleteAccount(kind: "patient" | "professional", id: string, name: string) {
    const reason = window.prompt(`Excluir ${name} definitivamente?\nInforme a justificativa (registrada na auditoria):`) ?? "";
    if (!reason.trim()) return;
    if (!window.confirm(`Confirmar exclusão definitiva de ${name}? Esta ação não pode ser desfeita. Com consultas no histórico, o banco bloqueia e orienta suspender.`)) return;
    const sb = getSupabase();
    if (!sb) { setFeedback("Não foi possível excluir: servidor não configurado."); return; }
    const result = await deleteAccountRemote(sb as never, kind, id, reason.trim());
    if (!result.ok) { setFeedback(`Não foi possível excluir: ${result.error}`); return; }
    patchState((s) => kind === "patient"
      ? { ...s, patients: s.patients.filter((x) => x.id !== id) }
      : { ...s, professionals: s.professionals.filter((x) => x.id !== id) });
    done(`${name} excluído(a) definitivamente.`);
  }

  async function sendPasswordReset(email: string) {
    const sb = getSupabase();
    if (!sb) { setFeedback("Configuração do servidor incompleta; nenhum e-mail foi enviado."); return; }
    await sb.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/redefinir-senha` });
    audit("user.password_reset_requested", "user", email);
    done("Se a conta existir, o link de redefinição foi enviado. A senha atual nunca é exibida.");
  }

  if (state.user?.role !== "admin") {
    return <div className="py-14 max-w-lg mx-auto card"><h1 className="text-2xl font-extrabold">Administração</h1>
      <p className="text-slate-600 mt-2">Acesso restrito à Superadministradora.</p>
      <a className="btn mt-5" href="/admin/entrar">Entrar</a></div>;
  }

  const q = query.trim().toLowerCase();
  const professionals = state.professionals.filter((p) => !q || `${p.name} ${p.council} ${professionalSpecialtyNames(p)}`.toLowerCase().includes(q));
  const pending = professionals.filter((p) => !p.approved && p.status !== "rejected");
  const patients = state.patients.filter((p) => !q || `${p.name} ${p.email}`.toLowerCase().includes(q));
  const series = dailySeries(state.appointments);
  const maxSeries = Math.max(1, ...series.map((s) => s.value));

  return (
    // Dashboard largo dentro da raiz administrativa separada (até 1680px).
    <div className="py-8 lg:flex gap-6 items-start">
      <ProfileSidebar title="Administração"
        items={SECTIONS.map(([id, label, icon]) => ({ id, label, icon }))}
        active={section} onSelect={(id) => setSection(id as Section)}
        profileName={state.user?.name ?? "Superadministradora"}
        profileSubtitle={ADMIN_ROLE_LABEL[role]}
        footer="Backoffice concentrado na Superadministradora. Sem ações clínicas de paciente ou médico." />

      <section className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold flex-1">{SECTIONS.find(([id]) => id === section)?.[1]}</h1>
          <input className="input glass-search w-full sm:!w-72" placeholder="Buscar nome, registro, e-mail…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Busca" />
        </div>
        <div>          <p className={`text-sm mt-2 rounded-2xl px-4 py-2.5 ${remoteError ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`} role="status">
            {remoteLoading ? "Fonte: Supabase — carregando dados reais…"
              : remoteError ? <>Fonte: Supabase (produção). Leitura bloqueada em {remoteError}. Nenhum dado fictício é exibido — aplique <code>supabase/fix-admin-rls.sql</code> no SQL Editor.</>
              : <>Fonte: Supabase — dados reais da plataforma (RLS). {state.professionals.length} médico(s) · {state.patients.length} paciente(s) · {state.appointments.length} consulta(s).</>}
          </p>
        </div>
        {feedback && <p className={`text-sm mt-3 rounded-2xl px-4 py-2.5 ${feedback.startsWith("Não foi possível") ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`} role="status">{feedback}</p>}

        {section === "overview" && <>
          <div className="glass-segmented flex-wrap mt-5" role="group" aria-label="Período">
            {([["today","Hoje"],["7d","7 dias"],["30d","30 dias"],["month","Mês atual"],["custom","Personalizado"]] as [Period,string][]).map(([id,label]) =>
              <button key={id} className={period===id?"btn !py-2 text-sm":"btn-ghost !py-2 text-sm"} onClick={() => setPeriod(id)}>{label}</button>)}
            {period === "custom" && <><input type="date" className="input !w-40" value={from} onChange={(e)=>setFrom(e.target.value)} /><input type="date" className="input !w-40" value={to} onChange={(e)=>setTo(e.target.value)} /></>}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 mt-5">
            {[["Pacientes",metrics.patients],["Profissionais ativos",metrics.activeProfessionals],["Aguardando aprovação",metrics.pendingProfessionals],
              ["Disponíveis agora",metrics.onlineProfessionals],["Consultas hoje",metrics.appointmentsToday],["Em andamento",metrics.inProgress],
              ["Finalizadas (período)",metrics.completed],["Chamados pendentes",metrics.openTickets],
              ["Faturamento bruto (período)",formatBRL(metrics.grossCents)],["Receita da plataforma",formatBRL(metrics.platformCents)]]
              .map(([label,value]) => <div key={String(label)} className="card !p-5"><p className="text-sm text-slate-500">{label}</p><p className="font-display text-2xl font-extrabold text-brand mt-1">{value}</p></div>)}
          </div>
          <div className="grid lg:grid-cols-2 gap-6 mt-6 items-start">
            <div className="card"><h2 className="font-extrabold">Consultas criadas — últimos 7 dias</h2>
              <div className="flex items-end gap-2 h-36 mt-4">{series.map((s) => <div key={s.label} className="flex-1 text-center">
                <div className="bg-brand rounded-t-lg mx-auto w-full" style={{ height: `${Math.max(4, (s.value/maxSeries)*110)}px` }} title={`${s.value}`} />
                <p className="text-xs text-slate-500 mt-1">{s.label}<br />{s.value}</p></div>)}</div></div>
            <div className="card"><h2 className="font-extrabold">Alertas e fila</h2><ul className="grid gap-2 text-sm mt-3">
              <li>Pré-cadastros aguardando: <strong>{pending.length}</strong></li>
              <li>Chamados abertos: <strong>{metrics.openTickets}</strong></li>
              <li>Próximas consultas hoje: <strong>{state.appointments.filter(a=>a.date===today&&a.status==="scheduled").length}</strong></li>
              {state.tickets.filter(t=>t.priority==="critical"||t.priority==="high").slice(0,3).map(t=><li key={t.id}><span className="inline-flex items-center gap-1.5"><Icon name="alert" className="size-4 text-amber-600" /> {t.protocol}</span> — {t.subject}</li>)}
            </ul></div>
          </div>
        </>}

        {(section === "professionals" || section === "approvals") && <>
          {section === "professionals" && can(role, "professionals.edit") && (<div className="card mt-5 text-sm text-slate-600">Cadastro real de médico (CRM/RQE) entra pelo cadastro em <strong>/cadastrar/profissional</strong> e é aprovado aqui em <strong>Aprovação de médicos</strong>. Nenhum registro fictício é criado em produção.</div>)}
          <div className="card !p-0 overflow-x-auto mt-5"><table className="w-full text-sm min-w-[820px]">
            <thead><tr className="text-left text-slate-500 border-b border-violet-100">{["Médico","Especialidade","Registro","Cadastro","Disponibilidade","Status","Consultas","Avaliação","Ações"].map(h=><th key={h} className="p-4">{h}</th>)}</tr></thead>
            <tbody>{(section==="approvals"?pending:professionals).map((p) => <tr key={p.id} className="border-b border-violet-50">
              <td className="p-4 font-semibold">{p.name}<br /><span className="font-normal text-slate-500">{p.email ?? "—"}</span></td>
              <td className="p-4">{professionalSpecialtyNames(p)}<br />{formatBRL(p.priceCents)}</td>
              <td className="p-4">{p.council}</td><td className="p-4">{p.createdAt ? formatDateBR(p.createdAt.slice(0,10)) : "—"}</td>
              <td className="p-4">{p.online ? "Disponível" : "Offline"}</td>
              <td className="p-4"><span className="chip">{PROF_STATUS[p.status ?? (p.approved?"approved":"pending")]}</span>{p.reviewNote && <p className="text-xs text-slate-500 mt-1">{p.reviewNote}</p>}</td>
              <td className="p-4">{state.appointments.filter(a=>a.professionalId===p.id).length}</td>
              <td className="p-4">Nota {p.rating} ({p.reviews})</td>
              <td className="p-4"><div className="flex flex-wrap gap-2">
                {can(role,"professionals.approve") && !p.approved && <><button className="text-brand font-semibold" onClick={()=>setProfessional(p,"approved")}>Aprovar</button>
                <button className="font-semibold" onClick={()=>setProfessional(p,"correction_requested")}>Pedir correção</button>
                <button className="text-red-600 font-semibold" onClick={()=>setProfessional(p,"rejected")}>Reprovar</button></>}
                {can(role,"professionals.edit") && p.approved && <button className="text-red-600 font-semibold" onClick={()=>setProfessional(p,"suspended")}>Suspender</button>}
                {can(role,"professionals.edit") && p.status==="suspended" && <button className="text-brand font-semibold" onClick={()=>setProfessional(p,"approved")}>Reativar</button>}
                {p.email && <button className="font-semibold" onClick={()=>sendPasswordReset(p.email!)}>Redefinir senha</button>}
                {can(role,"professionals.edit") && <button className="text-red-700 font-bold" onClick={()=>deleteAccount("professional",p.id,p.name)}>Excluir</button>}
              </div></td></tr>)}
              {(section==="approvals"?pending:professionals).length===0 && <tr><td className="p-4 text-slate-500" colSpan={9}>Nenhum médico nesta lista.</td></tr>}
            </tbody></table></div>
          <p className="text-xs text-slate-500 mt-3">Documentação: anexos ficam no Supabase Storage (bucket privado) após a migration da Etapa 1; a verificação no conselho é registrada na justificativa/auditoria. Só aprovados aparecem para agendamento.</p>
        </>}

        {section === "patients" && <>
          {can(role,"patients.edit") && (<div className="card mt-5 text-sm text-slate-600">Pacientes reais entram pelo cadastro em <strong>/cadastrar/paciente</strong> (Supabase Auth), sem aprovação e aparecem aqui automaticamente.</div>)}
          <div className="card !p-0 overflow-x-auto mt-5"><table className="w-full text-sm min-w-[760px]">
            <thead><tr className="text-left text-slate-500 border-b border-violet-100">{["Nome","CPF","Contato","Cadastro","Consultas","Plano","Status","Ações"].map(h=><th key={h} className="p-4">{h}</th>)}</tr></thead>
            <tbody>{patients.map((p)=><tr key={p.id} className="border-b border-violet-50">
              <td className="p-4 font-semibold">{p.name}</td><td className="p-4">{maskCpf(p.cpf)}</td>
              <td className="p-4">{p.email}<br />{p.phone ?? ""}</td><td className="p-4">{formatDateBR(p.createdAt.slice(0,10))}</td>
              <td className="p-4">{state.appointments.filter(a=>a.patientEmail===p.email).length}</td><td className="p-4">{p.plan ?? "—"}</td>
              <td className="p-4"><span className="chip">{p.status==="active"?"Ativo":p.status==="suspended"?"Suspenso":"Inativo"}</span></td>
              <td className="p-4"><div className="flex flex-wrap gap-2">
                <button className="font-semibold" onClick={()=>sendPasswordReset(p.email)}>Redefinir senha</button>
                {can(role,"patients.edit") && <button className="text-red-600 font-semibold" onClick={()=>{const j=window.prompt("Justificativa:")??"";if(!j)return;const next=p.status==="active"?"suspended":"active";const sb=getSupabase();if(sb){void sb.rpc("admin_set_patient_status", { p_patient_id: p.id, p_status: next });}patchState(s=>({...s,patients:s.patients.map(x=>x.id===p.id?{...x,status:next}:x)}));audit("patient.status_changed","patient",p.id,j);done("Status do paciente atualizado.");}}>{p.status==="active"?"Suspender":"Reativar"}</button>}
                {can(role,"patients.edit") && <button className="text-red-700 font-bold" onClick={()=>deleteAccount("patient",p.id,p.name)}>Excluir</button>}
              </div></td></tr>)}
              {patients.length===0 && <tr><td className="p-4 text-slate-500" colSpan={8}>Nenhum paciente encontrado.</td></tr>}
            </tbody></table></div>
          <p className="text-xs text-slate-500 mt-3">Sem acesso a diagnósticos, prescrições, mensagens clínicas ou prontuários nesta área.</p>
        </>}

        {section === "appointments" && <div className="grid gap-3 mt-5">
          {state.appointments.filter(a=>!q||`${a.patientName} ${a.patientEmail}`.toLowerCase().includes(q)).map((a)=>{
            const prof=state.professionals.find(p=>p.id===a.professionalId);
            const pay=state.payments.find(p=>p.appointmentId===a.id);
            return <article key={a.id} className="card !p-5 flex flex-wrap gap-4 items-center">
              <div className="flex-1 min-w-56"><strong>{a.patientName}</strong> → {prof?.name ?? "—"}
                <p className="text-sm text-slate-600">{specialtyById(a.specialtyId)?.name} · {formatDateBR(a.date)} às {a.time} · {a.kind==="urgent"?"Pronto atendimento":"Agendada"}</p>
                <p className="text-xs text-slate-500">Pagamento: {pay ? `${formatBRL(pay.amountCents)} · ${STATUS_LABEL[pay.status]}` : "sem registro"} (status financeiro independente)</p></div>
              <span className="chip">{STATUS_LABEL[a.status]}</span>
              {can(role,"appointments.edit") && a.status==="scheduled" && <>
                <button className="font-semibold text-brand" onClick={()=>{const date=window.prompt("Nova data (AAAA-MM-DD):",a.date);const time=window.prompt("Novo horário (HH:MM):",a.time);if(!date||!time)return;
                  const conflict=state.appointments.some(x=>x.id!==a.id&&x.professionalId===a.professionalId&&x.date===date&&x.time===time&&x.status!=="cancelled");
                  if(conflict){setFeedback("Conflito: profissional já tem consulta nesse horário.");return;}
                  const sb=getSupabase();if(sb){void sb.from("appointments").update({starts_at:new Date(`${date}T${time}:00`).toISOString()}).eq("id",a.id);}patchState(s=>({...s,appointments:s.appointments.map(x=>x.id===a.id?{...x,date,time}:x)}));audit("appointment.rescheduled","appointment",a.id);done("Consulta reagendada.");}}>Reagendar</button>
                <button className="font-semibold text-red-600" onClick={()=>{const j=window.prompt("Motivo do cancelamento:")??"";if(!j)return;const sb=getSupabase();if(sb){void sb.from("appointments").update({status:"cancelled",cancel_reason:j}).eq("id",a.id);}patchState(s=>({...s,appointments:s.appointments.map(x=>x.id===a.id?{...x,status:"cancelled"}:x)}));audit("appointment.cancelled","appointment",a.id,j);done("Consulta cancelada com justificativa.");}}>Cancelar</button>
              </>}
            </article>;})}
          {state.appointments.length===0 && <div className="card text-slate-500">Nenhuma consulta.</div>}
        </div>}

        {section === "availability" && <div className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 mt-5">
          {state.professionals.filter(p=>p.approved).map((p)=>{
            const busy=state.appointments.some(a=>a.professionalId===p.id&&a.date===today&&a.status==="in_progress");
            const status=p.status==="suspended"?"Suspenso":busy?"Em atendimento":p.online?"Disponível":"Offline";
            return <article key={p.id} className="card !p-5"><strong>{p.name}</strong>
              <p className="text-sm text-slate-600">{professionalSpecialtyNames(p)} · {formatBRL(p.priceCents)}</p>
              <p className="mt-2"><span className="chip">{status}</span></p>
              <p className="text-sm mt-2">Próximos horários: {p.nextSlots.slice(0,4).join(", ") || "—"}</p>
              <p className="text-sm">Consultas hoje: {state.appointments.filter(a=>a.professionalId===p.id&&a.date===today).length}</p></article>;})}
        </div>}

        {section === "support" && <SupportSection tickets={state.tickets} canReply={can(role,"support.reply")}
          onChange={(tickets, action, id) => { patchState(s=>({...s,tickets}));
            const sb=getSupabase(); const t=tickets.find(x=>x.id===id);
            if(sb&&t){ void sb.from("support_tickets").update({status:t.status,updated_at:new Date().toISOString()}).eq("id",id);
              const last=t.messages[t.messages.length-1];
              if(action==="support.replied"&&last) void sb.from("support_messages").insert({ticket_id:id,author_id:state.user?.id,body:last.body,internal:last.internal}); }
            audit(action,"support_ticket",id); done("Chamado atualizado."); }} />}

        {section === "audit" && <div className="card !p-0 overflow-x-auto mt-5"><table className="w-full text-sm min-w-[720px]">
          <thead><tr className="text-left text-slate-500 border-b border-violet-100">{["Quando","Administrador","Ação","Entidade","Justificativa","Resultado"].map(h=><th key={h} className="p-4">{h}</th>)}</tr></thead>
          <tbody>{state.audit.map(a=><tr key={a.id} className="border-b border-violet-50"><td className="p-4">{new Date(a.createdAt).toLocaleString("pt-BR")}</td>
            <td className="p-4">{a.actor}</td><td className="p-4">{a.action}</td><td className="p-4">{a.entity} · {a.entityId}</td>
            <td className="p-4">{a.justification || "—"}</td><td className="p-4">{a.result}</td></tr>)}
            {state.audit.length===0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Nenhuma ação administrativa registrada ainda nesta fonte.</td></tr>}
          </tbody></table></div>}

        {section === "staff" && <div className="grid gap-4 mt-5">
          <article className="card !p-5"><strong>Superadministradora</strong>
            <p className="text-sm text-slate-600 mt-1">Perfil administrativo único: concentra configurações, credenciamento de médicos, operação, suporte, financeiro, compliance e auditoria.</p>
            <p className="text-sm text-slate-600 mt-2">Não agenda/paga como paciente, não entra em plantão, não atende, não prescreve e não edita prontuário.</p></article>
          <p className="text-sm text-slate-600">MFA aal2: pendente de enrollment no Supabase Auth, sem bypass. Auditoria append-only registra as ações.</p>
        </div>}

        {["ops","editorial","catalog","prescriptions","backoffice-audit"].includes(section) && <BackofficePanel view={section as never} />}
        {section === "settings" && <div className="card mt-5 grid gap-3 text-sm">
          <h2 className="font-extrabold text-base">Configurações da Etapa 1</h2>
          <p>Autenticação: Supabase Auth. Recuperação de senha por link temporário, sem exibir senha.</p>
          <p>Privacidade: dados administrativos separados dos clínicos; prontuário/receita fora deste painel; CPF mascarado; auditoria de ações sensíveis.</p>
          <p>Comissão da plataforma: 10% (configurável/versionada entra na Etapa 2 financeira).</p>
          <p>Saúde operacional, planos, relatórios e exportações: Etapas 2/3, sem botões fictícios aqui.</p>
        </div>}
      </section>
    </div>
  );
}

function SupportSection({ tickets, canReply, onChange }: { tickets: import("@/lib/types").SupportTicket[]; canReply: boolean;
  onChange: (t: import("@/lib/types").SupportTicket[], action: string, id: string) => void }) {
  const [reply,setReply]=useState<Record<string,string>>({});
  const [internal,setInternal]=useState<Record<string,boolean>>({});
  return <div className="grid gap-4 mt-5">
    {tickets.map((t)=><article key={t.id} className="card !p-5">
      <div className="flex flex-wrap gap-3 items-center"><strong>{t.protocol} — {t.subject}</strong>
        <span className="chip">{TICKET_STATUS[t.status]}</span><span className="chip">{t.priority}</span></div>
      <p className="text-sm text-slate-600 mt-1">{t.requesterName} ({t.requesterType==="patient"?"paciente":"profissional"}) · {t.category} · {new Date(t.createdAt).toLocaleString("pt-BR")}</p>
      <p className="text-sm mt-2">{t.description}</p>
      <div className="grid gap-2 mt-3">{t.messages.map((m,i)=><p key={i} className={`text-sm rounded-2xl px-3 py-2 ${m.internal?"bg-amber-50":"bg-violet-50"}`}>
        <strong>{m.author}{m.internal?" (nota interna)":""}:</strong> {m.body}</p>)}</div>
      {canReply && <div className="flex flex-wrap gap-2 mt-4">
        <input className="input flex-1 min-w-56" placeholder="Responder ou nota interna…" value={reply[t.id]??""} onChange={e=>setReply({...reply,[t.id]:e.target.value})} />
        <label className="text-sm flex items-center gap-1"><input type="checkbox" checked={!!internal[t.id]} onChange={e=>setInternal({...internal,[t.id]:e.target.checked})} /> interna</label>
        <button className="btn !py-2 text-sm" onClick={()=>{const body=(reply[t.id]??"").trim();if(!body)return;
          onChange(tickets.map(x=>x.id===t.id?{...x,status:"in_progress",updatedAt:new Date().toISOString(),messages:[...x.messages,{author:"Suporte",body,internal:!!internal[t.id],createdAt:new Date().toISOString()}]}:x),"support.replied",t.id);setReply({...reply,[t.id]:""});}}>Enviar</button>
        <select className="input !w-52" value={t.status} aria-label="Status do chamado" onChange={e=>onChange(tickets.map(x=>x.id===t.id?{...x,status:e.target.value as TicketStatus,updatedAt:new Date().toISOString()}:x),"support.status_changed",t.id)}>
          {(Object.keys(TICKET_STATUS) as TicketStatus[]).map(s=><option key={s} value={s}>{TICKET_STATUS[s]}</option>)}</select>
      </div>}
    </article>)}
    {tickets.length===0 && <div className="card text-slate-500">Nenhum chamado.</div>}
    <p className="text-xs text-slate-500">Suporte não faz diagnóstico nem orientação clínica; casos clínicos vão ao profissional responsável.</p>
  </div>;
}
