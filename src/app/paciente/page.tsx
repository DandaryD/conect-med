"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { specialtyById } from "@/lib/data";
import { fetchMyAppointments } from "@/lib/appointments";
import { bookingStateLabel, isPaymentCleared } from "@/lib/booking";
import { getSupabase } from "@/lib/supabase";
import {
  attachmentDownloadUrl, documentLabel, fetchPatientProfile, listAttachments,
  listPatientDocuments, listPatientPayments, updatePatientHealth,
  type PatientAttachment, type PatientPayment, type PatientProfile,
} from "@/lib/patient-panel";
import type { Appointment } from "@/lib/types";
import type { PrescriptionSummary } from "@/lib/prescriptions";
import { formatDateBR, formatBRL } from "@/lib/utils";

// Portal do paciente com menu lateral enxuto: Início, Minhas consultas,
// Receitas e documentos, Meus exames e anexos, Meu perfil e saúde,
// Financeiro e ajuda. Tudo de dados reais (RLS); sem plano inventado,
// sem rascunho/nota interna — documento só signed/revoked.
type Section = "inicio" | "consultas" | "documentos" | "anexos" | "perfil" | "financeiro";
const MENU: [Section, string][] = [
  ["inicio", "🏠 Início"],
  ["consultas", "🗓️ Minhas consultas"],
  ["documentos", "💊 Receitas e documentos"],
  ["anexos", "📎 Meus exames e anexos"],
  ["perfil", "👤 Meu perfil e saúde"],
  ["financeiro", "💳 Financeiro e ajuda"],
];

type Apt = Appointment & { professionalName?: string; professionalCouncil?: string };

export default function Paciente() {
  const [section, setSection] = useState<Section>("inicio");
  const [mine, setMine] = useState<Apt[]>([]);
  const [loadError, setLoadError] = useState("");
  const [docs, setDocs] = useState<PrescriptionSummary[]>([]);
  const [attachments, setAttachments] = useState<PatientAttachment[]>([]);
  const [attachError, setAttachError] = useState("");
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [payments, setPayments] = useState<PatientPayment[]>([]);
  const [phone, setPhone] = useState("");
  const [allergies, setAllergies] = useState("");
  const [saveMsg, setSaveMsg] = useState("");

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchMyAppointments().then((rows) => { if (active) setMine(rows); })
        .catch(() => { if (active) setLoadError("Não foi possível carregar suas consultas."); });
      listPatientDocuments().then((rows) => { if (active) setDocs(rows); }).catch(() => {});
    };
    load();
    const t = setInterval(load, 15000);
    listAttachments().then((rows) => { if (active) setAttachments(rows); })
      .catch((e: Error) => { if (active) setAttachError(e.message); });
    fetchPatientProfile().then((row) => {
      if (active && row) { setProfile(row); setPhone(row.phone ?? ""); setAllergies(row.allergies ?? ""); }
    }).catch(() => {});
    listPatientPayments().then((rows) => { if (active) setPayments(rows); }).catch(() => {});
    return () => { active = false; clearInterval(t); };
  }, []);

  const upcoming = mine.filter((a) => ["scheduled", "waiting", "in_progress"].includes(a.status));
  const past = mine.filter((a) => ["completed", "cancelled"].includes(a.status));
  const examDocs = docs.filter((d) => d.recipeType === "exam_request");

  async function cancel(id: string) {
    const sb = getSupabase();
    const { error } = sb ? await sb.rpc("patient_cancel_appointment", { p_appointment_id: id })
      : { error: new Error("sem sessão") };
    if (!error) setMine((rows) => rows.map((a) => a.id === id ? { ...a, status: "cancelled" } : a));
  }

  async function saveHealth() {
    setSaveMsg("");
    try {
      await updatePatientHealth({ phone, allergies });
      setSaveMsg("Salvo ✓");
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  }

  const aptRow = (a: Apt) => (
    <article key={a.id} className="card !p-5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid place-items-center size-11 rounded-2xl text-xl" style={{ background: specialtyById(a.specialtyId)?.color }}>
          {specialtyById(a.specialtyId)?.icon}
        </span>
        <div className="flex-1 min-w-48">
          <strong>{specialtyById(a.specialtyId)?.name} · {a.professionalName ?? "Aguardando médico"}</strong>
          <p className="text-sm text-slate-600">
            {formatDateBR(a.date)} às {a.time} · {a.kind === "urgent" ? "Consulta agora" : "Agendada"}
            {a.professionalCouncil ? ` · ${a.professionalCouncil}` : ""} · {a.reason}
          </p>
          {docs.filter((d) => d.appointmentId === a.id).map((d) => (
            <p key={d.id} className="text-sm mt-1">
              📄 {documentLabel(d.recipeType)}{d.status === "revoked" ? " (REVOGADO)" : ""}{" "}
              <a className="text-brand font-semibold" href={`/api/prescricoes/${d.id}/pdf`}>Baixar PDF</a>
            </p>
          ))}
        </div>
        <span className="chip">{bookingStateLabel(a.kind, a.status, a.paymentStatus)}</span>
      </div>
      {["scheduled", "waiting"].includes(a.status) && isPaymentCleared(a.paymentStatus) && (
        <div className="flex gap-2.5 mt-4">
          <Link href={`/sala-de-espera?consulta=${a.id}`} className="btn !py-2.5 text-sm">Entrar na sala de espera</Link>
          <button className="btn-ghost !py-2.5 text-sm !text-red-600 !border-red-200" onClick={() => cancel(a.id)}>Cancelar</button>
        </div>
      )}
    </article>
  );

  const docRow = (d: PrescriptionSummary) => (
    <article key={d.id} className="card !p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-48">
          <strong>📄 {documentLabel(d.recipeType)} — {d.professionalName}</strong>
          <p className="text-sm text-slate-600">
            {d.council} · {d.signedAt ? new Date(d.signedAt).toLocaleString("pt-BR") : ""}
            {d.verificationCode ? ` · Código ${d.verificationCode}` : ""}
          </p>
          {d.verificationCode && (
            <a className="text-brand text-sm font-semibold" href={`/verificar/${d.verificationCode}`}>Verificar código</a>
          )}
        </div>
        <span className={`chip ${d.status === "revoked" ? "!bg-red-100 !text-red-700" : ""}`}>
          {d.status === "revoked" ? "REVOGADO" : "Assinado ✓"}
        </span>
      </div>
      <a className="btn !py-2.5 text-sm mt-4 inline-block" href={`/api/prescricoes/${d.id}/pdf`}>Baixar PDF</a>
    </article>
  );

  return (
    <div className="py-8 grid lg:grid-cols-[240px_1fr] gap-6 items-start">
      <nav className="card !p-3 flex lg:flex-col gap-1.5 overflow-x-auto" aria-label="Menu do paciente">
        {MENU.map(([key, label]) => (
          <button key={key} onClick={() => setSection(key)} aria-current={section === key}
            className={`text-left whitespace-nowrap rounded-2xl px-4 py-2.5 text-sm font-semibold ${section === key ? "bg-brand text-white" : "hover:bg-brand-soft text-brand-dark"}`}>
            {label}
          </button>
        ))}
        <p className="text-xs text-slate-500 px-4 py-3 max-lg:hidden">
          🚨 Emergência: ligue <strong>192 (SAMU)</strong>. Teleconsulta não substitui pronto-socorro.
        </p>
      </nav>

      <div className="min-w-0">
        {loadError && <div className="card text-red-600 mb-4">{loadError}</div>}

        {section === "inicio" && (
          <>
            <div className="flex flex-wrap gap-3">
              <Link href="/pronto-atendimento" className="btn">⚡ Realizar consulta agora</Link>
              <Link href="/agendar" className="btn-ghost">📅 Marcar horário</Link>
            </div>
            <h2 className="text-xl font-extrabold mt-8">Próximas consultas ({upcoming.length})</h2>
            <div className="grid gap-4 mt-4">
              {upcoming.map(aptRow)}
              {upcoming.length === 0 && (
                <div className="card text-slate-600">Nenhuma consulta marcada. Use <strong>Consulta agora</strong> para falar com um médico de plantão ou marque um horário.</div>
              )}
            </div>
          </>
        )}

        {section === "consultas" && (
          <>
            <h2 className="text-xl font-extrabold">Próximas ({upcoming.length})</h2>
            <div className="grid gap-4 mt-4">{upcoming.map(aptRow)}
              {upcoming.length === 0 && <p className="text-slate-500 text-sm">Nenhuma consulta próxima.</p>}</div>
            <h2 className="text-xl font-extrabold mt-10">Histórico ({past.length})</h2>
            <div className="grid gap-4 mt-4">{past.map(aptRow)}
              {past.length === 0 && <p className="text-slate-500 text-sm">Consultas concluídas e canceladas aparecem aqui, com os documentos de cada uma.</p>}</div>
          </>
        )}

        {section === "documentos" && (
          <>
            <h2 className="text-xl font-extrabold">Receitas e documentos ({docs.length})</h2>
            <div className="grid gap-4 mt-4">{docs.map(docRow)}
              {docs.length === 0 && <p className="text-slate-500 text-sm">Nenhum documento emitido ainda. Ele aparece aqui após o médico assinar.</p>}</div>
          </>
        )}

        {section === "anexos" && (
          <>
            <h2 className="text-xl font-extrabold">Meus exames e anexos</h2>
            {examDocs.length > 0 && <div className="grid gap-4 mt-4">{examDocs.map(docRow)}</div>}
            <div className="grid gap-4 mt-4">
              {attachments.map((a) => (
                <article key={a.id} className="card !p-5 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-48">
                    <strong>📎 {a.fileName}</strong>
                    <p className="text-sm text-slate-600">
                      {new Date(a.createdAt).toLocaleString("pt-BR")} · {(a.sizeBytes / 1024).toFixed(0)} KB · {a.mine ? "enviado por você" : "recebido na consulta"}
                    </p>
                  </div>
                  <button className="btn !py-2.5 text-sm" onClick={async () => {
                    try { window.open(await attachmentDownloadUrl(a.id), "_blank", "noopener"); }
                    catch (e) { setAttachError(e instanceof Error ? e.message : "Não foi possível abrir."); }
                  }}>Abrir</button>
                </article>
              ))}
              {attachError && <p className="text-sm text-amber-700">{attachError}</p>}
              {attachments.length === 0 && !attachError && (
                <p className="text-slate-500 text-sm">Nenhum anexo ainda. Durante a consulta, envie foto ou exame em PDF pelo chat da sala.</p>
              )}
            </div>
          </>
        )}

        {section === "perfil" && (
          <>
            <h2 className="text-xl font-extrabold">Meu perfil e saúde</h2>
            {profile ? (
              <div className="card mt-4 grid gap-4 max-w-xl">
                <p className="text-sm"><strong>{profile.name}</strong><br />
                  <span className="text-slate-600">{profile.email}</span>
                  {profile.birthDate && <><br /><span className="text-slate-600">Nascimento: {formatDateBR(profile.birthDate)}</span></>}
                </p>
                <label className="grid gap-1.5 text-sm font-semibold">Telefone / WhatsApp
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(00) 00000-0000" />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">Alergias conhecidas
                  <input className="input" value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="Ex.: dipirona, penicilina ou nenhuma" />
                  <span className="text-xs font-normal text-slate-500">Informado por você, para agilizar o atendimento.</span>
                </label>
                <div className="flex items-center gap-3">
                  <button className="btn !py-2.5 text-sm" onClick={saveHealth}>Salvar</button>
                  {saveMsg && <span className="text-sm text-slate-600">{saveMsg}</span>}
                </div>
              </div>
            ) : <p className="text-slate-500 text-sm mt-4">Carregando seu perfil…</p>}
          </>
        )}

        {section === "financeiro" && (
          <>
            <h2 className="text-xl font-extrabold">Financeiro e ajuda</h2>
            <div className="grid gap-4 mt-4">
              {payments.map((pay) => (
                <article key={pay.id} className="card !p-5 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-48">
                    <strong>{formatBRL(pay.amountCents)}</strong>
                    <p className="text-sm text-slate-600">
                      {new Date(pay.createdAt).toLocaleString("pt-BR")} · {pay.method === "pix" ? "Pix" : "Cartão"}
                    </p>
                  </div>
                  <span className="chip">{pay.status === "paid" ? "Pago ✓" : pay.status === "pending" ? "Aguardando pagamento" : pay.status}</span>
                </article>
              ))}
              {payments.length === 0 && (
                <p className="text-slate-500 text-sm">Nenhum pagamento registrado. Consultas pagas ou liberadas aparecem aqui; sem cobrança, nada é inventado.</p>
              )}
              <div className="card text-sm text-slate-600">
                <strong className="text-ink">Ajuda</strong>
                <p className="mt-1">Problema com consulta, pagamento ou acesso? Fale com o suporte do Connect Med pelo canal informado no seu cadastro. Em emergência, ligue <strong>192 (SAMU)</strong>.</p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
