"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { specialtyById } from "@/lib/data";
import { useAppState } from "@/lib/store";
import { fetchMyAppointments } from "@/lib/appointments";
import { bookingStateLabel, isPaymentCleared } from "@/lib/booking";
import { getSupabase } from "@/lib/supabase";
import type { Appointment } from "@/lib/types";
import type { PrescriptionSummary } from "@/lib/prescriptions";
import { formatDateBR } from "@/lib/utils";

// Painel do paciente: minhas consultas, receitas e cancelamento.
export default function Paciente() {
  const state = useAppState();
  const [remote, setRemote] = useState<(Appointment & { professionalName?: string })[] | null>(null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let active = true;
    const load = () => fetchMyAppointments()
      .then((rows) => { if (active) setRemote(rows); })
      .catch(() => { if (active) setLoadError("Não foi possível carregar suas consultas."); });
    load();
    const t = setInterval(load, 15000);
    return () => { active = false; clearInterval(t); };
  }, []);
  const mine = remote ?? [];
  const [prescriptions, setPrescriptions] = useState<PrescriptionSummary[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => {
      const sb = getSupabase();
      if (!sb) return;
      sb.rpc("list_my_prescriptions").then(({ data }) => {
        if (active && Array.isArray(data)) setPrescriptions(data as PrescriptionSummary[]);
      });
    };
    load();
    const t = setInterval(load, 15000);
    return () => { active = false; clearInterval(t); };
  }, []);
  const upcoming = mine.filter((a) => ["scheduled", "waiting", "in_progress"].includes(a.status));
  const past = mine.filter((a) => ["completed", "cancelled"].includes(a.status));

  async function cancel(id: string) {
    const sb = getSupabase();
    const { error } = sb ? await sb.rpc("patient_cancel_appointment", { p_appointment_id: id })
      : { error: new Error("sem sessão") };
    if (!error) setRemote((rows) => (rows ?? []).map((a) => a.id === id ? { ...a, status: "cancelled" } : a));
  }

  const row = (a: (typeof mine)[number]) => {
    const profName: string | undefined = "professionalName" in a ? (a.professionalName as string | undefined) : undefined;
    return (
      <article key={a.id} className="card !p-5">
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid place-items-center size-11 rounded-2xl text-xl" style={{ background: specialtyById(a.specialtyId)?.color }}>
            {specialtyById(a.specialtyId)?.icon}
          </span>
          <div className="flex-1 min-w-48">
            <strong>{specialtyById(a.specialtyId)?.name} · {profName}</strong>
            <p className="text-sm text-slate-600">{formatDateBR(a.date)} às {a.time} · {a.kind === "urgent" ? "Consulta agora" : "Agendada"} · {a.reason}</p>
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
  };

  return (
    <div className="py-12">
      <div className="flex flex-wrap items-center justify-end gap-4">
        <Link href="/agendar" className="btn">📅 Marcar horário</Link>
        <Link href="/pronto-atendimento" className="btn-ghost">⚡ Consulta agora</Link>
      </div>

      <h2 className="text-xl font-extrabold mt-10">Próximas consultas ({upcoming.length})</h2>
      <div className="grid gap-4 mt-4">
        {upcoming.map(row)}
        {loadError && <div className="card text-red-600">{loadError}</div>}
        {upcoming.length === 0 && <div className="card text-slate-600">Nenhuma consulta ainda. <Link href="/agendar" className="text-brand font-semibold">Marcar um horário</Link> ou <Link href="/pronto-atendimento" className="text-brand font-semibold">consulta agora →</Link></div>}
      </div>

      <h2 className="text-xl font-extrabold mt-10">Minhas receitas ({prescriptions.length})</h2>
      <div className="grid gap-4 mt-4">
        {prescriptions.map((rx) => (
          <article key={rx.id} className="card !p-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-48">
                <strong>💊 Receita — {rx.professionalName}</strong>
                <p className="text-sm text-slate-600">
                  {rx.council} · {rx.signedAt ? new Date(rx.signedAt).toLocaleString("pt-BR") : ""}
                  {rx.verificationCode ? ` · Código ${rx.verificationCode}` : ""}
                </p>
              </div>
              <span className="chip">{rx.status === "revoked" ? "REVOGADA" : "Assinada ✓"}</span>
            </div>
            <a className="btn !py-2.5 text-sm mt-4 inline-block" href={`/api/prescricoes/${rx.id}/pdf`}>
              Baixar receita (PDF)
            </a>
          </article>
        ))}
        {prescriptions.length === 0 && (
          <p className="text-slate-500 text-sm">Nenhuma receita emitida ainda. Ela aparece aqui após o médico assinar.</p>
        )}
      </div>

      <h2 className="text-xl font-extrabold mt-10">Histórico ({past.length})</h2>
      <div className="grid gap-4 mt-4">
        {past.map(row)}
        {past.length === 0 && <p className="text-slate-500 text-sm">Consultas concluídas e canceladas aparecem aqui.</p>}
      </div>
    </div>
  );
}
