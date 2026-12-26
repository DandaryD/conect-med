"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { professionalSpecialtyNames, specialtyById } from "@/lib/data";
import { ShiftSidebarButton } from "@/components/ShiftPanel";
import PrescriptionPanel from "@/components/PrescriptionPanel";
import { sanitizeComplaintSummary } from "@/lib/dispatch";
import { finishConsultation } from "@/lib/dispatch-client";
import { professionalStatusInfo } from "@/lib/registration";
import { fetchMyAppointments } from "@/lib/appointments";
import { bookingStateLabel, canProfessionalAccept, isPaymentCleared } from "@/lib/booking";
import type { Appointment } from "@/lib/types";
import { getSupabase } from "@/lib/supabase";
import type { Professional } from "@/lib/types";
import { formatBRL, formatDateBR, splitPayment } from "@/lib/utils";
import ProfileSidebar from "@/components/ProfileSidebar";

// Painel do profissional: status de aprovação sempre visível. Agenda,
// atendimento, prontuário e receita só depois de aprovado pela administração.
export default function Profissional() {
  const [remoteMe, setRemoteMe] = useState<Professional | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(true);
  const [remoteError, setRemoteError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabase();
      if (!sb) { if (active) { setRemoteError("Não foi possível carregar seu cadastro."); setLoadingRemote(false); } return; }
      const { data: auth } = await sb.auth.getUser();
      if (!auth.user) { if (active) { setRemoteError("Entre com sua conta de profissional."); setLoadingRemote(false); } return; }
      const [{ data: row, error }, { data: profile }] = await Promise.all([
        sb.from("professionals").select("*").eq("user_id", auth.user.id).maybeSingle(),
        sb.from("users").select("name,email,phone").eq("id", auth.user.id).maybeSingle(),
      ]);
      if (!active) return;
      if (error || !row) {
        setRemoteError("Cadastro profissional ainda não encontrado para esta conta.");
      } else {
        setRemoteMe({
          id: row.id,
          name: profile?.name ?? auth.user.email?.split("@")[0] ?? "Profissional",
          email: profile?.email ?? auth.user.email,
          phone: profile?.phone ?? undefined,
          specialtyId: row.specialty_id,
          specialtyIds: Array.isArray(row.specialty_ids) && row.specialty_ids.length ? row.specialty_ids : [row.specialty_id].filter(Boolean),
          council: row.council || [row.council_type, row.council_state, row.council_number].filter(Boolean).join(" "),
          bio: row.bio ?? "",
          rating: Number(row.rating ?? 0),
          reviews: Number(row.reviews ?? 0),
          priceCents: Number(row.price_cents ?? 0),
          approved: Boolean(row.approved),
          online: Boolean(row.online),
          nextSlots: [],
          category: row.category ?? undefined,
          status: row.status ?? (row.approved ? "approved" : "pending"),
          createdAt: row.created_at,
          modalities: ["video", "chat"],
          reviewNote: row.review_note ?? undefined,
        });
      }
      setLoadingRemote(false);
    })();
    return () => { active = false; };
  }, []);

  const me = remoteMe ?? undefined;
  const statusInfo = me ? professionalStatusInfo(me.status, me.approved) : null;
  const [remoteAppointments, setRemoteAppointments] = useState<Appointment[]>([]);
  const [respondError, setRespondError] = useState("");
  useEffect(() => {
    if (!me?.approved) return;
    let active = true;
    const load = () => fetchMyAppointments()
      .then((rows) => { if (active) setRemoteAppointments(rows); })
      .catch(() => {});
    load();
    const t = setInterval(load, 10000);
    return () => { active = false; clearInterval(t); };
  }, [me?.id, me?.approved]);
  const mine = remoteAppointments;
  type MyPrescription = { id: string; appointmentId: string; status: string; recipeType?: string; patientName?: string; createdAt?: string; signedAt?: string; itemsCount?: number };
  const [myPrescriptions, setMyPrescriptions] = useState<MyPrescription[]>([]);
  const pendingPrescriptions = myPrescriptions.filter((r) => r.status === "draft").length;
  useEffect(() => {
    if (!me?.approved) return;
    const sb = getSupabase();
    if (!sb) return;
    sb.rpc("list_my_prescriptions").then(({ data }) => {
      if (Array.isArray(data)) setMyPrescriptions(data as MyPrescription[]);
    });
  }, [me?.id, me?.approved]);
  const urgentWaiting = mine.filter((a) => canProfessionalAccept(a.kind, a.status, a.paymentStatus));
  // Agenda: só consultas marcadas/agendadas — sem consulta agora nem encerradas.
  const scheduledOnly = mine.filter((a) => a.kind === "scheduled" && (a.status === "scheduled" || a.status === "waiting"));

  async function respondUrgent(id: string, accept: boolean) {
    setRespondError("");
    const sb = getSupabase();
    const { error } = sb
      ? await sb.rpc("professional_respond_urgent", { p_appointment_id: id, p_accept: accept })
      : { error: new Error("sem sessão") };
    if (error) { setRespondError(error.message); return; }
    setRemoteAppointments((rows) => rows.map((a) => a.id === id
      ? { ...a, status: accept ? "in_progress" : "cancelled" } : a));
  }
  const [selectedId, setSelectedId] = useState("");
  // Prontuário abre na LISTA de pacientes; a prescrição só abre ao clicar.
  const [recordOpen, setRecordOpen] = useState(false);
  const [section, setSection] = useState("inicio");
  const selected = mine.find((a) => a.id === selectedId) ?? mine[0];
  const [record, setRecord] = useState("");
  const earned = mine.filter((a) => a.status === "completed" && a.paymentStatus === "paid")
    .reduce((sum, a) => sum + splitPayment(a.amountCents ?? 0).professionalCents, 0);

  if (!me) {
    return (
      <div className="py-12">
        <div className="card max-w-xl">
          <h1 className="text-2xl font-extrabold">Painel do profissional</h1>
          <p className="text-slate-600 mt-2">
            {loadingRemote ? "Carregando seu cadastro e o status de aprovação…" : remoteError || "Entre com sua conta de profissional para acompanhar sua aprovação."}
          </p>
          {!loadingRemote && <Link href="/entrar" className="btn mt-5">Entrar</Link>}
        </div>
      </div>
    );
  }

  // Antes da aprovação, a tela mostra somente o andamento do cadastro.
  if (!statusInfo?.approved) {
    return (
      <div className="py-8 lg:flex gap-6 items-start">
        <ProfileSidebar title="Profissional"
          items={[{ id: "status", label: "Status de aprovação", icon: "hourglass" }]}
          active="status" onSelect={() => {}}
          profileName={me.name} profileSubtitle={me.council || "Cadastro profissional"} />
        <div className="card max-w-3xl flex-1">
          <p className="text-sm font-bold uppercase tracking-wider text-brand">Status de aprovação</p>
          <h1 className="mt-2 text-3xl font-extrabold">{me.name}</h1>
          <p className="mt-1 text-slate-600">
            {[me.category, professionalSpecialtyNames(me), me.council].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-6 rounded-3xl bg-amber-50 px-5 py-4 text-amber-900">
            <strong className="text-lg">⏳ {statusInfo?.label}</strong>
            <p className="mt-1 text-sm">{statusInfo?.description}</p>
            {me.reviewNote && <p className="mt-3 text-sm"><strong>Observação da administração:</strong> {me.reviewNote}</p>}
          </div>
          <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="font-bold">E-mail</dt><dd className="text-slate-600">{me.email ?? "—"}</dd></div>
            <div><dt className="font-bold">Telefone / WhatsApp</dt><dd className="text-slate-600">{me.phone ?? "—"}</dd></div>
            <div><dt className="font-bold">Modalidades</dt><dd className="text-slate-600">Videochamada e chat</dd></div>
            <div><dt className="font-bold">Cadastro enviado em</dt><dd className="text-slate-600">{me.createdAt ? new Date(me.createdAt).toLocaleString("pt-BR") : "—"}</dd></div>
          </dl>
          <p className="mt-6 text-sm text-slate-500">Você pode sair e voltar quando quiser para conferir esta tela. Agenda e atendimentos aparecem aqui somente depois da aprovação.</p>
        </div>
      </div>
    );
  }

  async function saveClinical() {
    if (!selected || !me) return;
    const sb = getSupabase();
    if (sb) {
      // Prontuário e receita reais nas tabelas (RLS do profissional).
      if (record.trim()) {
        await sb.from("medical_records").upsert(
          { appointment_id: selected.id, professional_id: me.id, notes: record.trim(), updated_at: new Date().toISOString() },
          { onConflict: "appointment_id" });
      }
    }
    // Finalizar libera o plantonista e varre a fila (só o médico da consulta).
    finishConsultation(selected.id).catch(() => {});
    setRemoteAppointments((rows) => rows.map((a) => a.id === selected.id
      ? { ...a, record: record || a.record, status: "completed" } : a));
  }

  return (
    <div className="py-8 lg:flex gap-6 items-start">
      <ProfileSidebar title="Profissional"
        items={[
          { id: "inicio", label: "Início", icon: "home" },
          { id: "agenda", label: "Minha agenda", icon: "calendar", badge: urgentWaiting.length },
          { id: "prontuario", label: "Prontuário e receita", icon: "pill", badge: pendingPrescriptions },
          { id: "financeiro", label: "Financeiro", icon: "card" },
        ]}
        active={section} onSelect={(id) => { setSection(id); setRecordOpen(false); }}
        profileName={me.name}
        profileSubtitle={`${professionalSpecialtyNames(me)}${me.council ? ` · ${me.council}` : ""}`}
        action={(rail) => <ShiftSidebarButton rail={rail} />} />
      <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-3xl font-extrabold">{me.name}</h1>
          <p className="text-slate-600 mt-1">{professionalSpecialtyNames(me)} · {me.council} · Nota {me.rating.toFixed(1).replace(".", ",")} ({me.reviews})</p>
        </div>
      </div>

      {section === "inicio" && <>
      <div className="grid sm:grid-cols-3 gap-4 mt-8">
        {[["Consultas na agenda", String(mine.length)], ["Concluídas", String(mine.filter((a) => a.status === "completed").length)], ["A receber (líquido)", formatBRL(earned)]].map(([label, value]) => (
          <div key={label} className="card !p-5"><p className="text-sm text-slate-500">{label}</p><p className="font-display text-2xl font-extrabold text-brand mt-1">{value}</p></div>
        ))}
      </div>

      {pendingPrescriptions > 0 && (
        <p className="card mt-6 !border-amber-200 bg-amber-50/60 text-sm">
          <strong>Prescrição pendente:</strong> {pendingPrescriptions} rascunho(s) aguardando
          assinatura. Abra em Prontuário e receita, na lista de pendentes, para revisar e assinar.
        </p>
      )}

      {urgentWaiting.length > 0 && (
        <section className="card mt-8 !border-emerald-200 bg-emerald-50/60">
          <h2 className="text-xl font-extrabold">Consulta agora aguardando você ({urgentWaiting.length})</h2>
          <p className="text-sm text-slate-600 mt-1">Pagamento confirmado. Aceite para iniciar o atendimento.</p>
          {respondError && <p className="text-sm text-red-600 mt-3">{respondError}</p>}
          <div className="grid gap-3 mt-4">
            {urgentWaiting.map((a) => (
              <article key={a.id} className="card !p-5 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-48">
                  <strong>{specialtyById(a.specialtyId)?.name ?? "Consulta agora"}</strong>
                  <p className="text-sm text-slate-600">{sanitizeComplaintSummary(a.reason) || "Consulta agora"} · {bookingStateLabel(a.kind, a.status, a.paymentStatus)}</p>
                </div>
                <button className="btn !py-2.5 text-sm" onClick={() => respondUrgent(a.id, true)}>Aceitar consulta</button>
                <button className="btn-ghost !py-2.5 text-sm !text-red-600 !border-red-200" onClick={() => respondUrgent(a.id, false)}>Recusar</button>
              </article>
            ))}
          </div>
        </section>
      )}

      </>}
      {section === "financeiro" && (
        <div className="grid sm:grid-cols-3 gap-4 mt-8">
          {[["Consultas na agenda", String(mine.length)], ["Concluídas", String(mine.filter((a) => a.status === "completed").length)], ["A receber (líquido)", formatBRL(earned)]].map(([label, value]) => (
            <div key={label} className="card !p-5"><p className="text-sm text-slate-500">{label}</p><p className="font-display text-2xl font-extrabold text-brand mt-1">{value}</p></div>
          ))}
        </div>
      )}
      {(section === "agenda" || section === "prontuario") && (
      <div className="grid gap-6 mt-8 items-start">
        {section === "agenda" && (
        <section>
          <h2 className="text-xl font-extrabold">Minha agenda</h2>
          <div className="grid gap-3 mt-4">
            {scheduledOnly.map((a) => (
              <article key={a.id} className={`card !p-5 cursor-pointer transition ${selected?.id === a.id ? "!border-brand ring-4 ring-[#fbd4da]" : ""}`} onClick={() => { setSelectedId(a.id); setRecord(a.record ?? ""); setRecordOpen(false); setSection("prontuario"); }}>
                <div className="flex items-start gap-3">
                  <div className="flex-1">
                    <strong>{a.patientName}</strong>
                    <p className="text-sm text-slate-600">{formatDateBR(a.date)} às {a.time} · {a.reason}</p>
                  </div>
                  <span className="chip">{bookingStateLabel(a.kind, a.status, a.paymentStatus)}</span>
                </div>
                {a.status !== "completed" && a.status !== "cancelled" && isPaymentCleared(a.paymentStatus) && (
                  <Link href={`/consulta/${a.id}`} className="btn !py-2 text-sm mt-3" onClick={(e) => e.stopPropagation()}>Iniciar atendimento</Link>
                )}
              </article>
            ))}
            {scheduledOnly.length === 0 && <div className="card text-slate-600">Nenhuma consulta marcada na sua agenda.</div>}
          </div>
        </section>
        )}
        {section === "prontuario" && !recordOpen && (() => {
          const attended = mine.filter((a) => a.status === "completed" || a.status === "in_progress");
          const prescribed = myPrescriptions.filter((r) => r.status === "signed");
          const drafts = myPrescriptions.filter((r) => r.status === "draft");
          const withPrescription = new Set(myPrescriptions.map((r) => r.appointmentId));
          const pendingAppointments = attended.filter((a) => !withPrescription.has(a.id));
          const openRecord = (appointmentId: string) => {
            const appt = mine.find((a) => a.id === appointmentId);
            setSelectedId(appointmentId); setRecord(appt?.record ?? ""); setRecordOpen(true);
          };
          const row = (key: string, title: string, subtitle: string, chip: string, appointmentId: string) => (
            <article key={key} className="card !p-4 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-48">
                <strong>{title}</strong>
                <p className="text-sm text-slate-600">{subtitle}</p>
              </div>
              <span className="chip">{chip}</span>
              <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => openRecord(appointmentId)}>
                Abrir prontuário
              </button>
            </article>
          );
          const fmt = (iso?: string) => iso ? new Date(iso).toLocaleString("pt-BR") : "";
          return (
          <section className="grid gap-8">
            <div>
              <h2 className="text-xl font-extrabold">Pendentes de receita/exame ({drafts.length + pendingAppointments.length})</h2>
              <div className="grid gap-3 mt-3">
                {drafts.map((r) => row(r.id, r.patientName || "Paciente",
                  `Rascunho de ${r.recipeType === "exam_request" ? "exame" : "receita"} · ${r.itemsCount ?? 0} item(ns) · ${fmt(r.createdAt)}`,
                  "Rascunho pendente", r.appointmentId))}
                {pendingAppointments.map((a) => row(a.id, a.patientName,
                  `${formatDateBR(a.date)} às ${a.time} · ${a.reason}`,
                  "Sem receita/exame", a.id))}
                {drafts.length + pendingAppointments.length === 0 && (
                  <div className="card text-slate-600">Nenhum paciente pendente de receita ou exame.</div>)}
              </div>
            </div>
            <div>
              <h2 className="text-xl font-extrabold">Prescritos ({prescribed.length})</h2>
              <div className="grid gap-3 mt-3">
                {prescribed.map((r) => row(r.id, r.patientName || "Paciente",
                  `${r.recipeType === "exam_request" ? "Exame solicitado" : "Receita emitida"} · ${r.itemsCount ?? 0} item(ns) · assinado em ${fmt(r.signedAt)}`,
                  "Assinado", r.appointmentId))}
                {prescribed.length === 0 && (
                  <div className="card text-slate-600">Nenhuma receita ou exame assinado ainda.</div>)}
              </div>
            </div>
            <div>
              <h2 className="text-xl font-extrabold">Pacientes atendidos ({attended.length})</h2>
              <div className="grid gap-3 mt-3">
                {attended.map((a) => row(a.id, a.patientName,
                  `${formatDateBR(a.date)} às ${a.time} · ${a.reason}`,
                  a.status === "completed" ? "Atendido" : "Em atendimento", a.id))}
                {attended.length === 0 && (
                  <div className="card text-slate-600">Nenhum paciente atendido ainda.</div>)}
              </div>
            </div>
          </section>
          );
        })()}
        {section === "prontuario" && recordOpen && (
        <section className="card">
          <button type="button" className="btn-ghost !py-2 text-sm mb-4" onClick={() => setRecordOpen(false)}>
            Voltar à lista de pacientes
          </button>
          <h2 className="text-xl font-extrabold">Prontuário e receita</h2>
          {selected ? (
            <>
              <p className="text-sm text-slate-600 mt-1">Paciente: <strong>{selected.patientName}</strong> · {formatDateBR(selected.date)} às {selected.time}</p>
              <div className="mt-5"><label className="label">Evolução / prontuário (sigiloso)</label>
                <textarea className="input" rows={4} value={record} onChange={(e) => setRecord(e.target.value)} placeholder="Queixa, exame, hipótese diagnóstica, conduta…" /></div>
              <div className="flex flex-wrap gap-2.5 mt-5">
                <button className="btn !py-2.5 text-sm" onClick={saveClinical}>Salvar e concluir consulta</button>
              </div>
              <PrescriptionPanel key={selected.id} appointmentId={selected.id} appointmentStatus={selected.status} />
            </>
          ) : <p className="text-slate-500 mt-3">Selecione um paciente da lista.</p>}
        </section>
        )}
      </div>
      )}
      </div>
    </div>
  );
}
