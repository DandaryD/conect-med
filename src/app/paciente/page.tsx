"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { specialtyById } from "@/lib/data";
import { updateState, useDemoState } from "@/lib/store";
import { fetchMyAppointments } from "@/lib/appointments";
import { bookingStateLabel, isPaymentCleared } from "@/lib/booking";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import type { Appointment } from "@/lib/types";
import { formatBRL, formatDateBR, STATUS_LABEL } from "@/lib/utils";

// Painel do paciente: minhas consultas, receitas e cancelamento.
export default function Paciente() {
  const state = useDemoState();
  const [remote, setRemote] = useState<(Appointment & { professionalName?: string })[] | null>(null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    const load = () => fetchMyAppointments()
      .then((rows) => { if (active) setRemote(rows); })
      .catch(() => { if (active) setLoadError("Não foi possível carregar suas consultas."); });
    load();
    const t = setInterval(load, 15000);
    return () => { active = false; clearInterval(t); };
  }, []);
  const mine = supabaseConfigured
    ? remote ?? []
    : state.user?.role === "patient"
      ? state.appointments.filter((a) => a.patientEmail === state.user!.email)
      : [];
  const upcoming = mine.filter((a) => ["scheduled", "waiting", "in_progress"].includes(a.status));
  const past = mine.filter((a) => ["completed", "cancelled"].includes(a.status));

  async function cancel(id: string) {
    if (supabaseConfigured) {
      const sb = getSupabase();
      const { error } = sb ? await sb.rpc("patient_cancel_appointment", { p_appointment_id: id })
        : { error: new Error("sem sessão") };
      if (!error) setRemote((rows) => (rows ?? []).map((a) => a.id === id ? { ...a, status: "cancelled" } : a));
      return;
    }
    updateState((s) => ({ ...s, appointments: s.appointments.map((a) => a.id === id ? { ...a, status: "cancelled" } : a) }));
  }

  const row = (a: (typeof mine)[number]) => {
    const profName: string | undefined = state.professionals.find((p) => p.id === a.professionalId)?.name ?? ("professionalName" in a ? (a.professionalName as string | undefined) : undefined);
    const pay = state.payments.find((p) => p.appointmentId === a.id);
    return (
      <article key={a.id} className="card !p-5">
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid place-items-center size-11 rounded-2xl text-xl" style={{ background: specialtyById(a.specialtyId)?.color }}>
            {specialtyById(a.specialtyId)?.icon}
          </span>
          <div className="flex-1 min-w-48">
            <strong>{specialtyById(a.specialtyId)?.name} · {profName}</strong>
            <p className="text-sm text-slate-600">{formatDateBR(a.date)} às {a.time} · {a.kind === "urgent" ? "Consulta agora" : "Agendada"} · {a.reason}</p>
            {pay && <p className="text-sm text-slate-600">Pagamento: {formatBRL(pay.amountCents)} via {pay.method === "pix" ? "Pix" : "cartão"} — {STATUS_LABEL[pay.status]}</p>}
          </div>
          <span className="chip">{supabaseConfigured ? bookingStateLabel(a.kind, a.status, a.paymentStatus) : STATUS_LABEL[a.status]}</span>
        </div>
        {a.prescription && (
          <div className="mt-4 rounded-2xl bg-violet-50 p-4 text-sm whitespace-pre-line">
            <strong>💊 Receita digital</strong>{"\n"}{a.prescription}
          </div>
        )}
        {["scheduled", "waiting"].includes(a.status) && (!supabaseConfigured || isPaymentCleared(a.paymentStatus)) && (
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
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-3xl font-extrabold">Olá, {state.user?.name ?? "paciente"} 👋</h1>
          <p className="text-slate-600 mt-1">Suas consultas, receitas e histórico em um só lugar.</p>
        </div>
        <Link href="/agendar" className="btn">📅 Marcar horário</Link>
        <Link href="/pronto-atendimento" className="btn-ghost">⚡ Consulta agora</Link>
      </div>

      <h2 className="text-xl font-extrabold mt-10">Próximas consultas ({upcoming.length})</h2>
      <div className="grid gap-4 mt-4">
        {upcoming.map(row)}
        {loadError && <div className="card text-red-600">{loadError}</div>}
        {upcoming.length === 0 && <div className="card text-slate-600">Nenhuma consulta ainda. <Link href="/agendar" className="text-brand font-semibold">Marcar um horário</Link> ou <Link href="/pronto-atendimento" className="text-brand font-semibold">consulta agora →</Link></div>}
      </div>

      <h2 className="text-xl font-extrabold mt-10">Histórico ({past.length})</h2>
      <div className="grid gap-4 mt-4">
        {past.map(row)}
        {past.length === 0 && <p className="text-slate-500 text-sm">Consultas concluídas e canceladas aparecem aqui.</p>}
      </div>
    </div>
  );
}
