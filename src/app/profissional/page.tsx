"use client";
import Link from "next/link";
import { useState } from "react";
import { specialtyById } from "@/lib/data";
import { notify, updateState, useDemoState } from "@/lib/store";
import { formatBRL, formatDateBR, splitPayment, STATUS_LABEL } from "@/lib/utils";

// Painel do profissional: agenda, atendimento, prontuário e receita (PDF via impressão).
export default function Profissional() {
  const state = useDemoState();
  // No demo, o painel mostra a agenda da Dra. Ana (ou do profissional logado, se existir).
  const me = state.professionals.find((p) => p.name === state.user?.name) ?? state.professionals[0];
  const mine = me ? state.appointments.filter((a) => a.professionalId === me.id) : [];
  const [selectedId, setSelectedId] = useState("");
  const selected = mine.find((a) => a.id === selectedId) ?? mine[0];
  const [record, setRecord] = useState("");
  const [prescription, setPrescription] = useState("");
  const earned = state.payments
    .filter((p) => p.status === "paid" && mine.some((a) => a.id === p.appointmentId))
    .reduce((sum, p) => sum + splitPayment(p.amountCents).professionalCents, 0);

  // Produção sem profissional carregado (seed vazio com Supabase): não quebra a página.
  if (!me) {
    return (
      <div className="py-12">
        <div className="card max-w-xl">
          <h1 className="text-2xl font-extrabold">Painel do profissional</h1>
          <p className="text-slate-600 mt-2">Nenhum profissional carregado ainda. Entre com sua conta de profissional para ver sua agenda, prontuários e receitas.</p>
          <Link href="/entrar" className="btn mt-5">Entrar</Link>
        </div>
      </div>
    );
  }

  function saveClinical() {
    if (!selected) return;
    updateState((s) => ({
      ...s,
      appointments: s.appointments.map((a) => a.id === selected.id
        ? { ...a, record: record || a.record, prescription: prescription || a.prescription, status: "completed" }
        : a),
    }));
    notify("Prontuário salvo", `Registro de ${selected.patientName} atualizado e receita liberada ao paciente.`, "/profissional");
  }

  return (
    <div className="py-12">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-3xl font-extrabold">{me.name}</h1>
          <p className="text-slate-600 mt-1">{specialtyById(me.specialtyId)?.name} · {me.council} · ⭐ {me.rating.toFixed(1).replace(".", ",")} ({me.reviews})</p>
        </div>
        <span className={`chip ${me.approved ? "!bg-emerald-100 !text-emerald-800" : "!bg-amber-100 !text-amber-800"}`}>
          {me.approved ? "✓ Perfil aprovado" : "⏳ Aguardando aprovação do admin"}
        </span>
        <button className="btn-ghost !py-2.5 text-sm" onClick={() =>
          updateState((s) => ({ ...s, professionals: s.professionals.map((p) => p.id === me.id ? { ...p, online: !p.online } : p) }))}>
          {me.online ? "🟢 Online — ficar offline" : "⚪ Offline — ficar online"}
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-4 mt-8">
        {[["Consultas na agenda", String(mine.length)], ["Concluídas", String(mine.filter((a) => a.status === "completed").length)], ["A receber (líquido)", formatBRL(earned)]].map(([label, value]) => (
          <div key={label} className="card !p-5"><p className="text-sm text-slate-500">{label}</p><p className="font-display text-2xl font-extrabold text-brand mt-1">{value}</p></div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6 mt-8 items-start">
        <section>
          <h2 className="text-xl font-extrabold">Minha agenda</h2>
          <div className="grid gap-3 mt-4">
            {mine.map((a) => (
              <article key={a.id} className={`card !p-5 cursor-pointer transition ${selected?.id === a.id ? "!border-brand ring-4 ring-violet-100" : ""}`} onClick={() => { setSelectedId(a.id); setRecord(a.record ?? ""); setPrescription(a.prescription ?? ""); }}>
                <div className="flex items-start gap-3">
                  <div className="flex-1">
                    <strong>{a.patientName}</strong>
                    <p className="text-sm text-slate-600">{formatDateBR(a.date)} às {a.time} · {a.reason}</p>
                  </div>
                  <span className="chip">{STATUS_LABEL[a.status]}</span>
                </div>
                {a.status !== "completed" && a.status !== "cancelled" && (
                  <Link href={`/consulta/${a.id}`} className="btn !py-2 text-sm mt-3" onClick={(e) => e.stopPropagation()}>🎥 Iniciar atendimento</Link>
                )}
              </article>
            ))}
            {mine.length === 0 && <div className="card text-slate-600">Nenhuma consulta na sua agenda ainda.</div>}
          </div>
        </section>

        <section className="card">
          <h2 className="text-xl font-extrabold">Prontuário e receita</h2>
          {selected ? (
            <>
              <p className="text-sm text-slate-600 mt-1">Paciente: <strong>{selected.patientName}</strong> · {formatDateBR(selected.date)} às {selected.time}</p>
              <div className="mt-5"><label className="label">Evolução / prontuário (sigiloso)</label>
                <textarea className="input" rows={4} value={record} onChange={(e) => setRecord(e.target.value)} placeholder="Queixa, exame, hipótese diagnóstica, conduta…" /></div>
              <div className="mt-4"><label className="label">Receita digital</label>
                <textarea className="input" rows={3} value={prescription} onChange={(e) => setPrescription(e.target.value)} placeholder={"Ex.: Dipirona 500mg — 1 comprimido de 6/6h por 3 dias"} /></div>
              <div className="flex flex-wrap gap-2.5 mt-5">
                <button className="btn !py-2.5 text-sm" onClick={saveClinical}>Salvar e concluir consulta</button>
                <button className="btn-ghost !py-2.5 text-sm" onClick={() => window.print()}>🖨️ Imprimir / salvar PDF</button>
              </div>

              {/* Documento imprimível (receita) — CSS @media print mostra só esta área */}
              <div className="print-area card !shadow-none mt-6">
                <p className="font-display font-extrabold text-lg">Connect <span className="text-brand">Med</span> <span className="text-sm font-sans font-medium text-slate-500">· Receita digital</span></p>
                <hr className="border-violet-100 my-4" />
                <p className="text-sm"><strong>Paciente:</strong> {selected.patientName}<br />
                <strong>Profissional:</strong> {me.name} — {me.council}<br />
                <strong>Data:</strong> {formatDateBR(selected.date)} às {selected.time}</p>
                <p className="mt-4 whitespace-pre-line min-h-16">{prescription || selected.prescription || "— receita a preencher —"}</p>
                <p className="text-xs text-slate-400 mt-8">Documento gerado eletronicamente pelo Connect Med. Assinatura digital do profissional conforme ICP-Brasil em produção.</p>
              </div>
            </>
          ) : <p className="text-slate-500 mt-3">Selecione uma consulta da agenda.</p>}
        </section>
      </div>
    </div>
  );
}
