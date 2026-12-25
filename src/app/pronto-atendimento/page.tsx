"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SPECIALTIES, professionalHasSpecialty, professionalSpecialtyNames, specialtyById } from "@/lib/data";
import { updateState, useApprovedProfessionals, useDemoState } from "@/lib/store";
import { createBooking, startCheckout } from "@/lib/appointments";
import { supabaseConfigured } from "@/lib/supabase";
import { isTestWaiverEmail } from "@/lib/booking";
import type { PaymentMethod } from "@/lib/types";
import { formatBRL, uid } from "@/lib/utils";

// Consulta agora: paciente escolhe profissional ONLINE, paga e só então o
// médico recebe o pedido para aceitar. Sem Mercado Pago ligado, pagamento
// fica pendente, nada é cobrado e o médico ainda não é chamado.
export default function ProntoAtendimento() {
  const router = useRouter();
  const state = useDemoState();
  const approvedProfessionals = useApprovedProfessionals();
  const [specialtyId, setSpecialtyId] = useState("clinica-geral");
  const [professionalId, setProfessionalId] = useState("");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState("");
  const online = approvedProfessionals.filter((p) => p.online && professionalHasSpecialty(p, specialtyId));
  const professional = online.find((p) => p.id === professionalId) ?? online[0];
  const spec = specialtyById(specialtyId);
  const price = professional?.priceCents || spec?.priceCents || 0;
  const testWaiver = isTestWaiverEmail(state.user?.email);

  async function requestNow() {
    if (!professional) return setError("Nenhum profissional online nesta especialidade agora.");
    setError(""); setBusy(true);
    try {
      if (supabaseConfigured) {
        const booking = await createBooking({
          professionalId: professional.id, specialtyId,
          startsAtISO: new Date().toISOString(), kind: "urgent", reason, method,
        });
        const appointmentId = booking.id;
        // Perfil de teste liberado no banco: médico já recebe o pedido.
        if (booking.paymentStatus === "waived") {
          router.push(`/sala-de-espera?consulta=${appointmentId}`); return;
        }
        const checkout = await startCheckout({
          appointmentId, title: `Consulta agora ${spec?.name} — Connect Med`,
          amountCents: price, method, payerEmail: state.user?.email ?? "",
        });
        if (checkout.checkoutUrl) { window.location.href = checkout.checkoutUrl; return; }
        setPendingId(appointmentId);
        return;
      }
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

  if (pendingId) return (
    <div className="py-12 max-w-lg mx-auto text-center"><div className="card !p-10">
      <p className="text-6xl">⏳</p>
      <h1 className="text-2xl font-extrabold mt-4">Pedido registrado</h1>
      <p className="text-slate-600 mt-2">{spec?.name} com {professional?.name} · {formatBRL(price)}</p>
      <p className="text-amber-800 bg-amber-50 rounded-2xl px-4 py-3 mt-4 text-sm">
        Pagamento online ainda não liberado: <strong>nenhuma cobrança foi feita</strong>.
        Assim que o pagamento for confirmado, o médico online recebe o pedido e aceita a consulta.
      </p>
      <Link href="/paciente" className="btn mt-7">Ver em Minhas consultas</Link>
    </div></div>
  );

  return (
    <div className="py-12 max-w-2xl mx-auto">
      <span className="chip">⚡ Consulta agora</span>
      <h1 className="text-3xl md:text-4xl font-extrabold mt-3">Consulta agora com médico online</h1>
      <p className="text-slate-600 mt-2">Escolha a especialidade e um profissional online{testWaiver ? " — seu perfil de teste está liberado sem pagamento" : ", faça o pagamento"} e ele aceita sua consulta.
        Prefere outro horário? <Link href="/agendar" className="text-brand font-semibold">Marcar um horário →</Link></p>
      <div className="card mt-8">
        <label className="label">Especialidade</label>
        <div className="flex flex-wrap gap-2">
          {SPECIALTIES.map((s) => (
            <button key={s.id} onClick={() => { setSpecialtyId(s.id); setProfessionalId(""); }}
              className={`rounded-full px-4 py-2 text-sm font-semibold cursor-pointer ${specialtyId === s.id ? "bg-brand text-white" : "bg-brand-soft text-brand-dark"}`}>
              {s.icon} {s.name}</button>
          ))}
        </div>
        <h2 className="font-bold mt-7">Profissionais online agora ({online.length})</h2>
        {online.length === 0 && <p className="text-sm text-slate-600 mt-3">Nenhum profissional online em {spec?.name} neste momento. Você pode{" "}
          <Link href={`/agendar?especialidade=${specialtyId}`} className="text-brand font-semibold">marcar um horário</Link>.</p>}
        <ul className="grid gap-2.5 mt-4">
          {online.map((p) => (
            <li key={p.id}><button onClick={() => setProfessionalId(p.id)}
              className={`w-full flex items-center gap-3 text-sm text-left rounded-2xl border p-4 cursor-pointer ${professional?.id === p.id ? "border-brand ring-4 ring-violet-100" : "border-violet-100"}`}>
              <span className="size-2.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="flex-1 min-w-0"><strong className="block">{p.name}</strong>
                <span className="text-slate-500">{professionalSpecialtyNames(p)} · {p.council}</span></span>
              <strong className="text-brand">{testWaiver ? "Teste · R$ 0,00" : formatBRL(p.priceCents || price)}</strong>
            </button></li>
          ))}
        </ul>
        <div className="mt-6"><label className="label">O que você está sentindo?</label>
          <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Descreva seus sintomas para o profissional se preparar…" /></div>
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
        <button className="btn w-full mt-6" disabled={busy || !professional} onClick={requestNow}>
          {busy ? "Solicitando…" : professional ? (testWaiver ? "Solicitar consulta agora (teste sem pagamento)" : `Pagar ${formatBRL(price)} e solicitar consulta agora`) : "Sem profissional online"}
        </button>
        <p className="text-xs text-slate-400 mt-3 text-center">
          {testWaiver
            ? "Exceção só do seu perfil de teste: o médico recebe o pedido sem pagamento."
            : supabaseConfigured
              ? "O médico só é chamado depois do pagamento confirmado. Sem o Mercado Pago ligado, nada é cobrado e o pedido fica aguardando pagamento."
              : "Modo demo local: pagamento simulado, sem cobrança."}
        </p>
      </div>
      <div className="rounded-3xl bg-red-50 border border-red-100 p-5 mt-6 text-sm">
        <strong className="text-red-700">🚨 Sinais de emergência:</strong> dor no peito, falta de ar, desmaio, sangramento intenso ou sinais de AVC — ligue <strong>192</strong> imediatamente.
      </div>
    </div>
  );
}
