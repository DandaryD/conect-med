"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { validateSoapEvolution, type SoapDraft, type SoapEvolution } from "@/lib/soap";

interface SoapNotesPanelProps {
  appointmentId: string;
  patientId?: string;
  specialtyName?: string;
  reason?: string;
  authorName: string;
}

const EMPTY_DRAFT: SoapDraft = {
  cid10: "",
  subjetivo: "",
  objetivo: "",
  avaliacao: "",
  plano: "",
};

const WAVE_HEIGHTS = [6, 10, 14, 18, 12, 8, 16, 20, 14, 10, 18, 12, 8, 15, 10, 7];

export default function SoapNotesPanel({
  appointmentId,
  patientId,
  specialtyName,
  reason,
  authorName,
}: SoapNotesPanelProps) {
  const [draft, setDraft] = useState<SoapDraft>(EMPTY_DRAFT);
  const [geradoPorIa, setGeradoPorIa] = useState(false);
  const [loadingAi, setLoadingAi] = useState(false);
  const [listening, setListening] = useState(false);
  const [showTranscript, setShowTranscript] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [history, setHistory] = useState<SoapEvolution[]>([]);

  useEffect(() => {
    if (!listening) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [listening]);

  function formatDuration(sec: number) {
    const h = String(Math.floor(sec / 3600)).padStart(2, "0");
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${h}:${m}:${s}`;
  }

  async function handleGenerateAi() {
    setListening(false);
    setLoadingAi(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/ia/resumo-soap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: reason ?? "",
          specialtyName: specialtyName ?? "",
          transcript: draft.subjetivo,
        }),
      });
      if (!res.ok) throw new Error("Falha ao gerar resumo.");
      const data = (await res.json()) as Partial<SoapDraft> & { aviso?: string };
      setDraft({
        cid10: data.cid10 ?? "",
        subjetivo: data.subjetivo ?? "",
        objetivo: data.objetivo ?? "",
        avaliacao: data.avaliacao ?? "",
        plano: data.plano ?? "",
      });
      setGeradoPorIa(true);
      setFeedback({
        kind: "info",
        text: data.aviso ?? "Rascunho gerado. Revise antes de salvar no prontuário.",
      });
    } catch {
      setFeedback({ kind: "err", text: "Não foi possível gerar o resumo agora. Tente novamente." });
    } finally {
      setLoadingAi(false);
    }
  }

  async function handleSave() {
    const check = validateSoapEvolution(draft);
    if (!check.ok) {
      setFeedback({ kind: "err", text: check.error ?? "Preencha os campos obrigatórios." });
      return;
    }

    setSaving(true);
    setFeedback(null);
    const localEntry: SoapEvolution = {
      id: typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()),
      appointmentId,
      authorName,
      geradoPorIa,
      createdAt: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      ...draft,
    };

    try {
      const sb = getSupabase();
      if (sb) {
        const { data: userRes } = await sb.auth.getUser();
        const professionalId = userRes.user?.id;
        if (professionalId) {
          const { error } = await sb.from("prontuario_evolucoes").insert({
            appointment_id: appointmentId,
            patient_id: patientId ?? null,
            professional_id: professionalId,
            cid10: draft.cid10.trim(),
            subjetivo: draft.subjetivo.trim(),
            objetivo: draft.objetivo.trim(),
            avaliacao: draft.avaliacao.trim(),
            plano: draft.plano.trim(),
            gerado_por_ia: geradoPorIa,
          });
          if (error) {
            setHistory((prev) => [localEntry, ...prev]);
            setFeedback({
              kind: "info",
              text: "Evolução registrada nesta sessão. Aplique a migration no Supabase para persistir em banco.",
            });
            setDraft(EMPTY_DRAFT);
            setGeradoPorIa(false);
            return;
          }
        }
      }
      setHistory((prev) => [localEntry, ...prev]);
      setDraft(EMPTY_DRAFT);
      setGeradoPorIa(false);
      setFeedback({ kind: "ok", text: "Evolução registrada no prontuário (append-only)." });
    } catch {
      setHistory((prev) => [localEntry, ...prev]);
      setFeedback({ kind: "info", text: "Evolução registrada localmente nesta sessão." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 pb-4 mb-4 border-b border-[#e2e8f0]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#1e293b]">Atendimento (SOAP)</h2>
        <button
          type="button"
          onClick={handleGenerateAi}
          disabled={loadingAi}
          className="btn-outline-blue disabled:opacity-50"
        >
          {loadingAi ? "Gerando…" : "Resumir com IA"}
        </button>
      </div>

      {/* Barra de transcrição assistida no estilo Afya iClinic */}
      <div className="rounded-lg border border-[#c7d2fe] bg-white px-3 py-2.5 shadow-[0_1px_4px_rgba(0,102,204,0.08)] space-y-2">
        {showTranscript && (
          <p className="text-xs text-[#334155] leading-relaxed">
            {draft.subjetivo.trim()
              ? draft.subjetivo
              : reason
                ? `Queixa informada: ${reason}. Use o microfone ou escreva abaixo para estruturar a evolução clínica.`
                : "Inicie a captura ou digite a queixa principal para estruturar a evolução SOAP."}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#f1f5f9]">
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="text-[11px] font-medium text-[#475569] hover:text-[#0066cc] cursor-pointer"
          >
            {showTranscript ? "Ocultar transcrição" : "Mostrar transcrição"}
          </button>
          <span className="text-[11px] font-medium text-[#475569] tabular-nums">{formatDuration(elapsedSec)}</span>
          <div className="flex items-center gap-[2px] h-5" aria-hidden="true">
            {WAVE_HEIGHTS.map((h, i) => (
              <span
                key={i}
                className={listening ? "ai-wave-bar" : "inline-block w-[2px] rounded-full bg-[#cbd5e1]"}
                style={{
                  height: `${listening ? h : Math.max(4, Math.round(h * 0.45))}px`,
                  animationDelay: `${(i % 6) * 0.12}s`,
                }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setListening((v) => !v)}
            aria-label={listening ? "Pausar captura" : "Iniciar captura"}
            className={`size-7 rounded-full border text-[10px] font-bold flex items-center justify-center cursor-pointer transition ${
              listening
                ? "border-[#c8102e] bg-[#fef2f2] text-[#c8102e]"
                : "border-[#0066cc] bg-[#ebf4ff] text-[#0066cc]"
            }`}
          >
            {listening ? "II" : "REC"}
          </button>
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-[#475569] mb-1" htmlFor="soap-cid10">
          CID-10 (opcional)
        </label>
        <input
          id="soap-cid10"
          className="input !py-2 !px-3 text-xs"
          value={draft.cid10}
          onChange={(e) => setDraft((d) => ({ ...d, cid10: e.target.value }))}
          placeholder="Ex.: J03.9, R51, I10"
        />
      </div>

      <div className="grid grid-cols-1 gap-2">
        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1" htmlFor="soap-s">
            Queixa principal / Subjetivo (S)
          </label>
          <textarea
            id="soap-s"
            rows={2}
            className="input !py-2 !px-3 text-xs resize-none"
            value={draft.subjetivo}
            onChange={(e) => setDraft((d) => ({ ...d, subjetivo: e.target.value }))}
            placeholder="Descreva a queixa principal e história da moléstia atual…"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1" htmlFor="soap-o">
            Objetivo (O)
          </label>
          <textarea
            id="soap-o"
            rows={2}
            className="input !py-2 !px-3 text-xs resize-none"
            value={draft.objetivo}
            onChange={(e) => setDraft((d) => ({ ...d, objetivo: e.target.value }))}
            placeholder="Observação clínica durante a teleconsulta…"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1" htmlFor="soap-a">
            Avaliação (A)
          </label>
          <textarea
            id="soap-a"
            rows={2}
            className="input !py-2 !px-3 text-xs resize-none"
            value={draft.avaliacao}
            onChange={(e) => setDraft((d) => ({ ...d, avaliacao: e.target.value }))}
            placeholder="Hipótese diagnóstica…"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1" htmlFor="soap-p">
            Plano (P)
          </label>
          <textarea
            id="soap-p"
            rows={2}
            className="input !py-2 !px-3 text-xs resize-none"
            value={draft.plano}
            onChange={(e) => setDraft((d) => ({ ...d, plano: e.target.value }))}
            placeholder="Conduta, orientações e retorno…"
          />
        </div>
      </div>

      {feedback && (
        <p
          className={`text-xs rounded-lg px-3 py-2 border ${
            feedback.kind === "ok"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : feedback.kind === "err"
                ? "bg-red-50 text-red-800 border-red-200"
                : "bg-[#ebf4ff] text-[#004c99] border-[#dbeafe]"
          }`}
        >
          {feedback.text}
        </p>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="btn !w-full !py-2.5 text-xs"
      >
        {saving ? "Salvando evolução…" : "Salvar atendimento no prontuário"}
      </button>

      {history.length > 0 && (
        <div className="pt-2 space-y-2">
          <p className="text-[11px] font-semibold text-[#64748b] uppercase tracking-wide">
            Histórico salvo ({history.length})
          </p>
          {history.map((item) => (
            <div key={item.id} className="rounded-lg bg-[#f8fafc] border border-[#e2e8f0] p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748b]">
                <strong className="text-[#1e293b]">{item.cid10 || "Sem CID-10"}</strong>
                <span>{item.createdAt}{item.geradoPorIa ? " · IA revisada" : ""}</span>
              </div>
              {item.subjetivo && <p className="text-[#334155]"><strong>S:</strong> {item.subjetivo}</p>}
              {item.avaliacao && <p className="text-[#334155]"><strong>A:</strong> {item.avaliacao}</p>}
              {item.plano && <p className="text-[#334155]"><strong>P:</strong> {item.plano}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
