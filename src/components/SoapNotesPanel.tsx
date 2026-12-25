"use client";

import { useState } from "react";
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
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [history, setHistory] = useState<SoapEvolution[]>([]);

  async function handleGenerateAi() {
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
            // Caso a migration ainda não tenha sido aplicada no banco remoto,
            // mantém a evolução registrada na sessão atual com aviso claro.
            setHistory((prev) => [localEntry, ...prev]);
            setFeedback({
              kind: "info",
              text: "Evolução registrada nesta sessão. Aplique a nova migration no Supabase para persistir em banco.",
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
      setFeedback({ kind: "ok", text: "Evolução SOAP salva (registro imutável)." });
    } catch {
      setHistory((prev) => [localEntry, ...prev]);
      setFeedback({ kind: "info", text: "Evolução registrada localmente nesta sessão." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 pb-4 mb-4 border-b border-slate-200/80">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-ink">Prontuário SOAP</h2>
        <button
          type="button"
          onClick={handleGenerateAi}
          disabled={loadingAi}
          className="text-xs font-semibold text-brand hover:text-brand-dark underline-offset-2 hover:underline disabled:opacity-50 cursor-pointer"
        >
          {loadingAi ? "Gerando resumo…" : "Gerar resumo com IA"}
        </button>
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-slate-600 mb-1" htmlFor="soap-cid10">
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
          <label className="block text-[11px] font-semibold text-slate-600 mb-1" htmlFor="soap-s">
            S — Subjetivo
          </label>
          <textarea
            id="soap-s"
            rows={2}
            className="input !py-2 !px-3 text-xs resize-none"
            value={draft.subjetivo}
            onChange={(e) => setDraft((d) => ({ ...d, subjetivo: e.target.value }))}
            placeholder="Queixa principal e história relatada…"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1" htmlFor="soap-o">
            O — Objetivo
          </label>
          <textarea
            id="soap-o"
            rows={2}
            className="input !py-2 !px-3 text-xs resize-none"
            value={draft.objetivo}
            onChange={(e) => setDraft((d) => ({ ...d, objetivo: e.target.value }))}
            placeholder="Observação clínica na teleconsulta…"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1" htmlFor="soap-a">
            A — Avaliação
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
          <label className="block text-[11px] font-semibold text-slate-600 mb-1" htmlFor="soap-p">
            P — Plano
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
          className={`text-xs rounded-xl px-3 py-2 border ${
            feedback.kind === "ok"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : feedback.kind === "err"
                ? "bg-red-50 text-red-800 border-red-200"
                : "bg-brand-soft text-brand-dark border-pink-200"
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
        {saving ? "Salvando evolução…" : "Salvar evolução no PEP"}
      </button>

      {history.length > 0 && (
        <div className="pt-2 space-y-2">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Evoluções registradas ({history.length})
          </p>
          {history.map((item) => (
            <div key={item.id} className="rounded-xl bg-white/80 border border-slate-200 p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <strong className="text-ink">{item.cid10 || "Sem CID-10"}</strong>
                <span>{item.createdAt}{item.geradoPorIa ? " · IA revisada" : ""}</span>
              </div>
              {item.subjetivo && <p className="text-slate-700"><strong>S:</strong> {item.subjetivo}</p>}
              {item.avaliacao && <p className="text-slate-700"><strong>A:</strong> {item.avaliacao}</p>}
              {item.plano && <p className="text-slate-700"><strong>P:</strong> {item.plano}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
