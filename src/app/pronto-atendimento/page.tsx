"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { updateState, useApprovedProfessionals, useDemoState } from "@/lib/store";
import { professionalHasSpecialty, professionalSpecialtyNames } from "@/lib/data";
import { formatBRL, uid } from "@/lib/utils";

// Pronto atendimento: fila simulada com profissional online de clínica geral.
export default function ProntoAtendimento() {
  const router = useRouter();
  const state = useDemoState();
  const [reason, setReason] = useState("");
  const [queue, setQueue] = useState<number | null>(null); // posição na fila
  const approvedProfessionals = useApprovedProfessionals();
  const online = approvedProfessionals.filter((p) => p.online);

  useEffect(() => {
    if (queue === null || queue <= 0) return;
    const t = setTimeout(() => setQueue((q) => (q ?? 1) - 1), 2500);
    return () => clearTimeout(t);
  }, [queue]);

  function enter() {
    const prof = online.find((p) => professionalHasSpecialty(p, "clinica-geral")) ?? online[0];
    if (!prof) return;
    const id = uid("apt");
    const today = new Date();
    updateState((s) => ({
      ...s,
      appointments: [{
        id, patientName: s.user?.name ?? "Paciente Demo", patientEmail: s.user?.email ?? "paciente@demo.com",
        professionalId: prof.id, specialtyId: prof.specialtyId,
        date: today.toISOString().slice(0, 10),
        time: today.toTimeString().slice(0, 5),
        status: "waiting", reason: reason || "Pronto atendimento", kind: "urgent",
        createdAt: today.toISOString(),
      }, ...s.appointments],
      payments: [{ id: uid("pay"), appointmentId: id, amountCents: prof.priceCents, method: "pix", status: "paid", provider: "demo", createdAt: today.toISOString() }, ...s.payments],
    }));
    router.push(`/sala-de-espera?consulta=${id}`);
  }

  return (
    <div className="py-12 max-w-2xl mx-auto">
      <span className="chip">⚡ Atendimento imediato · 24h</span>
      <h1 className="text-3xl md:text-4xl font-extrabold mt-3">Pronto atendimento online</h1>
      <p className="text-slate-600 mt-2">Para sintomas que não podem esperar: febre, dor, mal-estar, renovação de receita e orientações rápidas.</p>

      <div className="card mt-8">
        <h2 className="font-bold">Profissionais online agora ({online.length})</h2>
        <ul className="grid gap-2.5 mt-4">
          {online.map((p) => (
            <li key={p.id} className="flex items-center gap-3 text-sm">
              <span className="size-2.5 rounded-full bg-emerald-500" />
              <strong>{p.name}</strong><span className="text-slate-500">{professionalSpecialtyNames(p)} · {p.council}</span>
              <span className="ml-auto font-semibold text-brand">{formatBRL(p.priceCents)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-6"><label className="label">O que você está sentindo?</label>
          <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Descreva seus sintomas para o profissional se preparar…" /></div>

        {queue === null ? (
          <button className="btn w-full mt-6" onClick={() => setQueue(3)}>Entrar na fila agora</button>
        ) : queue > 0 ? (
          <div className="text-center mt-6 bg-brand-soft/60 rounded-3xl p-6">
            <p className="text-4xl animate-pulse">⏳</p>
            <p className="font-bold mt-2">Você é o {queue}º da fila</p>
            <p className="text-sm text-slate-600">Tempo estimado: {queue} min. Não feche esta página.</p>
          </div>
        ) : (
          <button className="btn w-full mt-6" onClick={enter}>🎥 Profissional chamando — entrar na sala</button>
        )}
        <p className="text-xs text-slate-400 mt-3 text-center">Pagamento demo aprovado automaticamente nesta demonstração. Em produção, Pix/cartão antes de entrar na fila.</p>
      </div>

      <div className="rounded-3xl bg-red-50 border border-red-100 p-5 mt-6 text-sm">
        <strong className="text-red-700">🚨 Sinais de emergência:</strong> dor no peito, falta de ar, desmaio, sangramento intenso ou sinais de AVC — ligue <strong>192</strong> imediatamente.
      </div>
    </div>
  );
}
