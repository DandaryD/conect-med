"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { SPECIALTIES, professionalHasSpecialty, specialtyById } from "@/lib/data";
import { updateState, useApprovedProfessionals, useDemoState } from "@/lib/store";
import type { PaymentMethod } from "@/lib/types";
import { formatBRL, formatDateBR, isValidEmail, nextDays, uid } from "@/lib/utils";
import { freeSlots, isTestWaiverEmail, slotToISO } from "@/lib/booking";
import { createBooking, startCheckout } from "@/lib/appointments";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";

// Fluxo de agendamento em 4 passos: especialidade → profissional → horário → pagamento.
// Pagamento: chama /api/payments/checkout (Mercado Pago se configurado; senão demo).
function AgendarInner() {
  const params = useSearchParams();
  const state = useDemoState();
  const approvedProfessionals = useApprovedProfessionals();
  const [step, setStep] = useState(1);
  // Direção do último movimento: avançar entra da direita, voltar da esquerda.
  const [direction, setDirection] = useState<1 | -1>(1);
  const goToStep = (next: number) => { setDirection(next >= step ? 1 : -1); setStep(next); };
  const stepEnter = direction === 1 ? "step-enter-forward" : "step-enter-backward";
  const [specialtyId, setSpecialtyId] = useState(params.get("especialidade") ?? "clinica-geral");
  const [professionalId, setProfessionalId] = useState(params.get("profissional") ?? "");
  const [date, setDate] = useState(nextDays(7)[0]);
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [busy, setBusy] = useState(false);
  const [doneId, setDoneId] = useState("");
  const [error, setError] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [pendingPayment, setPendingPayment] = useState(false);
  const [waived, setWaived] = useState(false);
  const testWaiver = isTestWaiverEmail(state.user?.email);

  const professionals = useMemo(
    () => approvedProfessionals.filter((p) => professionalHasSpecialty(p, specialtyId)),
    [approvedProfessionals, specialtyId],
  );
  const professional = approvedProfessionals.find((p) => p.id === professionalId);
  const spec = specialtyById(specialtyId);
  const price = professional?.priceCents ?? spec?.priceCents ?? 0;
  const patientName = state.user?.name ?? name;
  const patientEmail = state.user?.email ?? email;

  // Horários reais do profissional no dia escolhido (grade padrão quando
  // ele ainda não cadastrou disponibilidade). Era o que faltava: o
  // profissional aprovado vinha sem nenhum horário para marcar.
  useEffect(() => {
    if (!professionalId) { setSlots([]); return; }
    if (!supabaseConfigured) {
      setSlots(freeSlots(date));
      return;
    }
    let active = true;
    setSlotsLoading(true);
    (async () => {
      const sb = getSupabase();
      const { data, error: rpcError } = sb
        ? await sb.rpc("professional_slots", { p_professional_id: professionalId, p_date: date })
        : { data: null, error: new Error("sem sessão") };
      if (!active) return;
      setSlots(!rpcError && Array.isArray(data)
        ? data.map((r: { slot: string }) => r.slot)
        : freeSlots(date));
      setSlotsLoading(false);
    })();
    return () => { active = false; };
  }, [professionalId, date]);

  async function pay() {
    setError("");
    if (!patientName.trim() || !isValidEmail(patientEmail)) return setError("Informe nome e um e-mail válido para confirmar.");
    setBusy(true);
    try {
      if (supabaseConfigured) {
        // Consulta real reservada no banco com pagamento pendente; o
        // checkout só cobra quando o Mercado Pago estiver ligado.
        const booking = await createBooking({
          professionalId, specialtyId, startsAtISO: slotToISO(date, time),
          kind: "scheduled", reason, method,
        });
        const appointmentId = booking.id;
        // Perfil de teste liberado no banco: sem checkout, sem cobrança.
        if (booking.paymentStatus === "waived") {
          setWaived(true); setPendingPayment(false); setDoneId(appointmentId); return;
        }
        const checkout = await startCheckout({
          appointmentId, title: `Consulta ${spec?.name} — Connect Med`,
          amountCents: price, method, payerEmail: patientEmail,
        });
        if (checkout.checkoutUrl) { window.location.href = checkout.checkoutUrl; return; }
        setPendingPayment(checkout.paymentPending);
        setDoneId(appointmentId);
        return;
      }
      const appointmentId = uid("apt");
      // Checkout no servidor: Mercado Pago real se houver token; demo caso contrário.
      const res = await fetch("/api/payments/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId, title: `Consulta ${spec?.name} — Connect Med`, amountCents: price, method, payerEmail: patientEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Falha no pagamento");
      if (data.checkoutUrl) { window.location.href = data.checkoutUrl; return; } // Mercado Pago
      // Demo: grava consulta + pagamento aprovado localmente.
      updateState((s) => ({
        ...s,
        appointments: [{
          id: appointmentId, patientName, patientEmail, professionalId, specialtyId,
          date, time, status: "scheduled", reason: reason || "Consulta agendada", kind: "scheduled",
          createdAt: new Date().toISOString(),
        }, ...s.appointments],
        payments: [{ id: uid("pay"), appointmentId, amountCents: price, method, status: "paid", provider: "demo", createdAt: new Date().toISOString() }, ...s.payments],
      }));
      setDoneId(appointmentId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro inesperado no pagamento.");
    } finally { setBusy(false); }
  }

  if (doneId) return (
    <div className="max-w-lg mx-auto py-16 text-center">
      <div className="card !p-10">
        <p className="text-6xl">🎉</p>
        <h1 className="text-2xl font-extrabold mt-4">{pendingPayment ? "Horário reservado!" : "Consulta confirmada!"}</h1>
        <p className="text-slate-600 mt-2">{spec?.name} com {professional?.name}<br />{formatDateBR(date)} às {time}{waived ? " · teste sem pagamento" : ` · ${formatBRL(price)} via ${method === "pix" ? "Pix" : "cartão"}`}{pendingPayment ? "" : supabaseConfigured ? "" : " (demo)"}</p>
        {waived && <p className="text-emerald-800 bg-emerald-50 rounded-2xl px-4 py-3 mt-4 text-sm">Perfil de teste liberado: <strong>nenhum pagamento é necessário</strong> para esta consulta.</p>}
        {pendingPayment && <p className="text-amber-800 bg-amber-50 rounded-2xl px-4 py-3 mt-4 text-sm">Pagamento online ainda não liberado: <strong>nenhuma cobrança foi feita</strong>. Seu horário ficou reservado aguardando pagamento em Minhas consultas.</p>}
        <div className="flex gap-3 justify-center mt-7">
          <Link href={`/sala-de-espera?consulta=${doneId}`} className="btn">Ir para sala de espera</Link>
          <Link href="/paciente" className="btn-ghost">Minhas consultas</Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="py-12 max-w-3xl mx-auto">
      <h1 className="text-3xl font-extrabold">Agendar consulta</h1>
      <ol className="flex gap-2 mt-6">
        {["Especialidade", "Profissional", "Horário", "Pagamento"].map((label, i) => (
          <li key={label} aria-current={step === i + 1 ? "step" : undefined}
            className={`step-chip relative flex-1 overflow-hidden text-center text-xs md:text-sm font-semibold rounded-full py-2 bg-brand-soft ${step >= i + 1 ? "text-white" : "text-brand-dark"}`}>
            <span aria-hidden className="step-fill absolute inset-0 bg-brand" style={{ transform: `scaleX(${step >= i + 1 ? 1 : 0})` }} />
            <span className="relative">{i + 1}. {label}</span>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className={`grid sm:grid-cols-2 gap-3 mt-8 ${stepEnter}`}>
          {SPECIALTIES.map((s) => (
            <button key={s.id} onClick={() => { setSpecialtyId(s.id); setProfessionalId(""); goToStep(2); }}
              className={`card pressable !p-5 text-left cursor-pointer hover:border-brand ${specialtyId === s.id ? "!border-brand ring-4 ring-violet-100" : ""}`}>
              <span className="text-2xl">{s.icon}</span>
              <strong className="block mt-1">{s.name}</strong>
              <span className="text-sm text-slate-600">a partir de {formatBRL(s.priceCents)}</span>
            </button>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className={`grid gap-3 mt-8 ${stepEnter}`}>
          {professionals.length === 0 && <div className="card text-slate-600">Nenhum profissional aprovado nesta especialidade ainda. <button className="text-brand font-semibold cursor-pointer" onClick={() => goToStep(1)}>Escolher outra</button></div>}
          {professionals.map((p) => (
            <button key={p.id} onClick={() => { setProfessionalId(p.id); goToStep(3); }}
              className="card pressable !p-5 text-left cursor-pointer hover:border-brand flex items-center gap-4">
              <span className="grid place-items-center size-12 rounded-full bg-brand-soft text-brand-dark font-display font-extrabold shrink-0">
                {p.name.replace(/^(Dra?\.?|)\s*/i, "").split(" ").map((w) => w[0]).slice(0, 2).join("")}
              </span>
              <span className="flex-1 min-w-0">
                <strong className="block">{p.name} {p.online && <span className="chip ml-1">● online</span>}</strong>
                <span className="text-sm text-slate-600">{p.council} · ⭐ {p.rating.toFixed(1).replace(".", ",")} ({p.reviews})</span>
              </span>
              <strong className="text-brand">{formatBRL(p.priceCents)}</strong>
            </button>
          ))}
          <button className="btn-ghost self-start" onClick={() => goToStep(1)}>← Voltar</button>
        </div>
      )}

      {step === 3 && professional && (
        <div className={`card mt-8 ${stepEnter}`}>
          <h2 className="font-bold text-lg">{professional.name} · {spec?.name}</h2>
          <p className="label mt-5">Dia</p>
          <div className="flex flex-wrap gap-2">
            {nextDays(7).map((d) => (
              <button key={d} onClick={() => { setDate(d); setTime(""); }} className={`rounded-full px-4 py-2 text-sm font-semibold cursor-pointer ${date === d ? "bg-brand text-white" : "bg-brand-soft text-brand-dark"}`}>{formatDateBR(d)}</button>
            ))}
          </div>
          <p className="label mt-5">Horário</p>
          {slotsLoading && <p className="text-sm text-slate-500">Carregando horários…</p>}
          {!slotsLoading && slots.length === 0 && <p className="text-sm text-slate-600">Sem horários livres neste dia. Escolha outro dia.</p>}
          <div className="flex flex-wrap gap-2">
            {slots.map((t) => (
              <button key={t} onClick={() => setTime(t)} className={`rounded-full px-4 py-2 text-sm font-semibold cursor-pointer ${time === t ? "bg-brand text-white" : "bg-brand-soft text-brand-dark"}`}>{t}</button>
            ))}
          </div>
          <div className="mt-5"><label className="label">Motivo da consulta (opcional)</label>
            <textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: dor de cabeça há 2 dias" /></div>
          <div className="flex gap-3 mt-6">
            <button className="btn-ghost" onClick={() => goToStep(2)}>← Voltar</button>
            <button className="btn" disabled={!time} onClick={() => goToStep(4)}>Continuar para pagamento</button>
          </div>
        </div>
      )}

      {step === 4 && professional && (
        <div className={`card mt-8 ${stepEnter}`}>
          <h2 className="font-bold text-lg">Resumo e pagamento</h2>
          <dl className="grid gap-1.5 text-sm mt-4 bg-brand-soft/60 rounded-2xl p-4">
            <div className="flex justify-between"><dt>Especialidade</dt><dd className="font-semibold">{spec?.name}</dd></div>
            <div className="flex justify-between"><dt>Profissional</dt><dd className="font-semibold">{professional.name}</dd></div>
            <div className="flex justify-between"><dt>Quando</dt><dd className="font-semibold">{formatDateBR(date)} às {time}</dd></div>
            <div className="flex justify-between text-base"><dt>Total</dt><dd className="font-extrabold text-brand">{testWaiver ? "R$ 0,00 (teste)" : formatBRL(price)}</dd></div>
          </dl>
          {!state.user && (
            <div className="grid sm:grid-cols-2 gap-4 mt-5">
              <div><label className="label">Seu nome</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div><label className="label">Seu e-mail</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            </div>
          )}
          {testWaiver
            ? <p className="text-sm text-emerald-800 bg-emerald-50 rounded-2xl p-4 mt-5">Perfil de teste liberado: esta consulta não precisa de pagamento.</p>
            : <p className="label mt-5">Forma de pagamento</p>}
          {!testWaiver && <div className="grid grid-cols-2 gap-3">
            {([["pix", "⚡ Pix", "Aprovação imediata"], ["card", "💳 Cartão", "Crédito ou débito"]] as const).map(([m, t, d]) => (
              <button key={m} onClick={() => setMethod(m)} className={`pressable rounded-3xl border p-4 text-left cursor-pointer ${method === m ? "border-brand ring-4 ring-violet-100" : "border-violet-100"}`}>
                <strong className="block">{t}</strong><span className="text-sm text-slate-600">{d}</span>
              </button>
            ))}
          </div>}
          {!testWaiver && method === "pix" && <p className="text-sm text-slate-600 bg-violet-50 rounded-2xl p-4 mt-4">▦ QR Code Pix é gerado no checkout do Mercado Pago quando configurado. No modo demo, o pagamento é aprovado na hora, sem cobrança.</p>}
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5 mt-4">{error}</p>}
          <div className="flex gap-3 mt-6">
            <button className="btn-ghost" onClick={() => goToStep(3)}>← Voltar</button>
            <button className="btn flex-1" disabled={busy} onClick={pay}>{busy ? "Processando…" : testWaiver ? "Confirmar consulta de teste" : `Pagar ${formatBRL(price)} e confirmar`}</button>
          </div>
          {!testWaiver && <p className="text-xs text-slate-400 mt-3 text-center">Pagamento processado pelo Mercado Pago quando configurado. Sem configuração, checkout demo — nada é cobrado.</p>}
        </div>
      )}
    </div>
  );
}

export default function Agendar() {
  return <Suspense fallback={<p className="py-16 text-center text-slate-500">Carregando agendamento…</p>}><AgendarInner /></Suspense>;
}
