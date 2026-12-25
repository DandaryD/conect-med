"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SPECIALTIES, professionalHasSpecialty, specialtyById } from "@/lib/data";
import { updateState, useApprovedProfessionals, useDemoState } from "@/lib/store";
import { startCheckout } from "@/lib/appointments";
import { supabaseConfigured } from "@/lib/supabase";
import { isTestWaiverEmail } from "@/lib/booking";
import { GLOBAL_WAIT_SECONDS, searchFeedback } from "@/lib/dispatch";
import {
  cancelUrgentSearch, fetchUrgentStatus, requestUrgentConsultation,
  type UrgentStatus,
} from "@/lib/dispatch-client";
import type { PaymentMethod } from "@/lib/types";
import { formatBRL, uid } from "@/lib/utils";

// Consulta agora com fila sequencial: o paciente NÃO escolhe o médico.
// Depois do pagamento confirmado (ou perfil de teste liberado), o banco
// chama os plantonistas da especialidade um a um (25s cada, até 5 min).
export default function ProntoAtendimento() {
  const router = useRouter();
  const state = useDemoState();
  const approvedProfessionals = useApprovedProfessionals();
  const [specialtyId, setSpecialtyId] = useState("clinica-geral");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searchId, setSearchId] = useState("");
  const [search, setSearch] = useState<UrgentStatus | null>(null);
  const onlineCount = approvedProfessionals.filter(
    (p) => p.online && professionalHasSpecialty(p, specialtyId),
  ).length;
  const spec = specialtyById(specialtyId);
  const price = spec?.priceCents ?? 0;
  const testWaiver = isTestWaiverEmail(state.user?.email);

  // Acompanha a busca: aceite leva direto para a sala de vídeo.
  useEffect(() => {
    if (!searchId || !supabaseConfigured) return;
    let active = true;
    const poll = () => fetchUrgentStatus(searchId)
      .then((status) => {
        if (!active || !status) return;
        setSearch(status);
        if (status.status === "in_progress") router.push(`/consulta/${searchId}`);
      })
      .catch(() => {});
    poll();
    const t = setInterval(poll, 2000);
    return () => { active = false; clearInterval(t); };
  }, [searchId, router]);

  async function requestNow() {
    setError(""); setBusy(true);
    try {
      if (supabaseConfigured) {
        const booking = await requestUrgentConsultation({ specialtyId, reason, method });
        setSearchId(booking.appointmentId);
        if (booking.paymentStatus === "waived") return; // já entrou na fila
        const checkout = await startCheckout({
          appointmentId: booking.appointmentId,
          title: `Consulta agora ${spec?.name} — Connect Med`,
          amountCents: booking.amountCents || price, method,
          payerEmail: state.user?.email ?? "",
        });
        if (checkout.checkoutUrl) { window.location.href = checkout.checkoutUrl; return; }
        return; // aguardando pagamento: a tela de busca explica
      }
      const professional = approvedProfessionals.find(
        (p) => p.online && professionalHasSpecialty(p, specialtyId),
      ) ?? approvedProfessionals[0];
      if (!professional) throw new Error("Nenhum profissional disponível no modo demo.");
      const id = uid("apt"); const today = new Date();
      updateState((s) => ({ ...s,
        appointments: [{ id, patientName: s.user?.name ?? "Paciente Demo", patientEmail: s.user?.email ?? "paciente@demo.com",
          professionalId: professional.id, specialtyId, date: today.toISOString().slice(0, 10),
          time: today.toTimeString().slice(0, 5), status: "waiting", reason: reason || "Consulta agora",
          kind: "urgent", paymentStatus: "paid", amountCents: price, createdAt: today.toISOString() }, ...s.appointments],
        payments: [{ id: uid("pay"), appointmentId: id, amountCents: price, method, status: "paid", provider: "demo", createdAt: today.toISOString() }, ...s.payments],
      }));
      router.push(`/sala-de-espera?consulta=${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível solicitar a consulta agora.");
    } finally { setBusy(false); }
  }

  async function cancelSearch() {
    if (!searchId) return;
    setBusy(true);
    try {
      await cancelUrgentSearch(searchId);
      setSearchId(""); setSearch(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível cancelar a busca.");
    } finally { setBusy(false); }
  }

  if (searchId) {
    const timedOut = search?.status === "cancelled" && search.endReason === "global_timeout";
    const cancelled = search?.status === "cancelled" && !timedOut;
    return (
      <div className="py-12 max-w-lg mx-auto text-center"><div className="card !p-10">
        <p className="text-6xl">{timedOut || cancelled ? "⏰" : "🔎"}</p>
        <h1 className="text-2xl font-extrabold mt-4">
          {timedOut ? "Nenhum médico aceitou a tempo"
            : cancelled ? "Busca cancelada"
            : "Realizar consulta agora"}
        </h1>
        <p className="text-slate-600 mt-2">{spec?.name} · {testWaiver ? "teste sem pagamento" : formatBRL(price)}</p>
        {timedOut ? (
          <p className="text-amber-800 bg-amber-50 rounded-2xl px-4 py-3 mt-4 text-sm">
            A busca durou {Math.round(GLOBAL_WAIT_SECONDS / 60)} minutos sem aceite.
            Você pode tentar de novo ou marcar um horário.
          </p>
        ) : cancelled ? (
          <p className="text-slate-600 mt-4 text-sm">Sua busca foi encerrada.</p>
        ) : (
          <>
            <p className="text-brand-dark bg-brand-soft rounded-2xl px-4 py-3 mt-4 text-sm font-semibold" aria-live="polite">
              {searchFeedback(search?.attempts ?? 0, search?.paymentStatus ?? (testWaiver ? "waived" : "pending"))}
            </p>
            {search && search.paymentStatus === "pending" && (
              <p className="text-amber-800 bg-amber-50 rounded-2xl px-4 py-3 mt-3 text-sm">
                Pagamento online ainda não liberado: <strong>nenhuma cobrança foi feita</strong>.
                Assim que o pagamento for confirmado, chamamos os plantonistas um a um.
              </p>
            )}
            <p className="text-xs text-slate-400 mt-3">
              Chamamos um médico de plantão por vez, por até 25 segundos cada.
              Ao aceitar, você entra direto na sala de vídeo.
            </p>
          </>
        )}
        {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
        <div className="flex flex-wrap justify-center gap-3 mt-7">
          {!timedOut && !cancelled && (
            <button className="btn-ghost !text-red-600 !border-red-200" disabled={busy} onClick={cancelSearch}>
              Cancelar busca
            </button>
          )}
          {(timedOut || cancelled) && (
            <button className="btn" onClick={() => { setSearchId(""); setSearch(null); }}>
              Tentar de novo
            </button>
          )}
          <Link href="/agendar" className="btn-ghost">Marcar um horário</Link>
          <Link href="/paciente" className="btn-ghost">Minhas consultas</Link>
        </div>
      </div></div>
    );
  }

  return (
    <div className="py-12 max-w-2xl mx-auto">
      <span className="chip">⚡ Consulta agora</span>
      <h1 className="text-3xl md:text-4xl font-extrabold mt-3">Realizar consulta agora</h1>
      <p className="text-slate-600 mt-2">
        Escolha a especialidade{testWaiver ? " — seu perfil de teste está liberado sem pagamento" : " e faça o pagamento"}:
        chamamos os médicos de plantão um a um, do mais ocioso para o próximo, até alguém aceitar.
        Prefere outro horário? <Link href="/agendar" className="text-brand font-semibold">Marcar um horário →</Link>
      </p>
      <div className="card mt-8">
        <label className="label">Especialidade</label>
        <div className="flex flex-wrap gap-2">
          {SPECIALTIES.map((s) => (
            <button key={s.id} onClick={() => setSpecialtyId(s.id)}
              className={`rounded-full px-4 py-2 text-sm font-semibold cursor-pointer ${specialtyId === s.id ? "bg-brand text-white" : "bg-brand-soft text-brand-dark"}`}>
              {s.icon} {s.name}</button>
          ))}
        </div>
        <p className="text-sm text-slate-600 mt-5">
          {onlineCount > 0
            ? <>🟢 <strong>{onlineCount}</strong> profissional(is) de plantão em {spec?.name} agora.</>
            : <>Nenhum plantonista online em {spec?.name} neste momento — a busca dura até {Math.round(GLOBAL_WAIT_SECONDS / 60)} minutos e chama quem entrar de plantão.</>}
        </p>
        <div className="mt-6"><label className="label">O que você está sentindo?</label>
          <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Descreva seus sintomas. Um resumo curto é mostrado ao médico antes do aceite…" /></div>
        {testWaiver
          ? <p className="text-sm text-emerald-800 bg-emerald-50 rounded-2xl p-4 mt-5">Perfil de teste liberado: esta consulta não precisa de pagamento.</p>
          : <p className="label mt-5">Forma de pagamento</p>}
        {!testWaiver && <div className="grid grid-cols-2 gap-3">
          {([["pix", "⚡ Pix"], ["card", "💳 Cartão"]] as const).map(([m, t]) => (
            <button key={m} onClick={() => setMethod(m)}
              className={`pressable rounded-3xl border p-4 text-left cursor-pointer ${method === m ? "border-brand ring-4 ring-violet-100" : "border-violet-100"}`}>
              <strong className="block">{t}</strong></button>
          ))}
        </div>}
        {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5 mt-4">{error}</p>}
        <button className="btn w-full mt-6" disabled={busy} onClick={requestNow}>
          {busy ? "Solicitando…" : testWaiver
            ? "Realizar consulta agora (teste sem pagamento)"
            : `Pagar ${formatBRL(price)} e realizar consulta agora`}
        </button>
        <p className="text-xs text-slate-400 mt-3 text-center">
          {testWaiver
            ? "Exceção só do seu perfil de teste: a fila chama o plantonista sem pagamento."
            : supabaseConfigured
              ? "A fila só chama o médico depois do pagamento confirmado. Sem o Mercado Pago ligado, nada é cobrado e o pedido fica aguardando pagamento."
              : "Modo demo local: pagamento simulado, sem cobrança."}
        </p>
      </div>
      <div className="rounded-3xl bg-red-50 border border-red-100 p-5 mt-6 text-sm">
        <strong className="text-red-700">🚨 Sinais de emergência:</strong> dor no peito, falta de ar, desmaio, sangramento intenso ou sinais de AVC — ligue <strong>192</strong> imediatamente.
      </div>
    </div>
  );
}
