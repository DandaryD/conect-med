// Domínio de Prontuário SOAP e Resumo Clínico Assistido por IA.
// Sem uso de emojis (regra do repositório). Funções puras testáveis no Vitest.

export interface SoapDraft {
  cid10: string;
  subjetivo: string;
  objetivo: string;
  avaliacao: string;
  plano: string;
}

export interface SoapEvolution extends SoapDraft {
  id: string;
  appointmentId: string;
  authorName: string;
  geradoPorIa: boolean;
  createdAt: string;
}

export interface SoapSummaryInput {
  reason?: string;
  transcript?: string;
  specialtyName?: string;
}

export interface SoapSummaryResult extends SoapDraft {
  origem: "ia" | "template_clinico";
  aviso: string;
}

export function validateSoapEvolution(draft: Partial<SoapDraft>): { ok: boolean; error?: string } {
  const s = (draft.subjetivo ?? "").trim();
  const a = (draft.avaliacao ?? "").trim();
  const p = (draft.plano ?? "").trim();
  if (!s && !a && !p) {
    return {
      ok: false,
      error: "Preencha ao menos o Subjetivo, a Avaliação ou o Plano antes de salvar a evolução.",
    };
  }
  return { ok: true };
}

function suggestCidFromText(text: string): string {
  const t = text.toLowerCase();
  if (/garganta|amigdal|odinofagia/.test(t)) return "J03.9";
  if (/resfriado|coriza|espirro|nasal/.test(t)) return "J00";
  if (/enxaqueca|cefaleia|dor de cabeça|cabeca/.test(t)) return "R51";
  if (/pressao|pressão|hipertens|losartana/.test(t)) return "I10";
  if (/diabetes|glicemia|metformina/.test(t)) return "E11";
  if (/refluxo|gastrite|azia|pirose|estomago|estômago/.test(t)) return "K21";
  if (/lombar|coluna|costas/.test(t)) return "M54.5";
  return "";
}

export function buildSoapTemplateSummary(input: SoapSummaryInput): SoapSummaryResult {
  const reason = (input.reason ?? "").trim();
  const transcript = (input.transcript ?? "").trim();
  const baseText = transcript || reason || "queixa não especificada";
  const cid10 = suggestCidFromText(`${reason} ${transcript}`);

  return {
    cid10,
    subjetivo: reason
      ? `Paciente refere: ${reason}. ${transcript ? "Relato complementar capturado na sessão para revisão médica." : "Nega sinais de alarme espontaneamente relatados."}`
      : `Relato clínico capturado: ${baseText}.`,
    objetivo:
      "Avaliação por teleconsulta: paciente consciente, orientado, fala fluida, sem desconforto respiratório aparente ao vídeo.",
    avaliacao: cid10
      ? `Quadro clínico compatível com hipótese inicial (CID-10 sugerido: ${cid10}). Validar diagnóstico diferencial em consulta.`
      : "Quadro clínico em avaliação inicial por teleconsulta. Confirmar hipótese diagnóstica após exame dirigido.",
    plano:
      "Orientar medidas gerais, hidratação e sinais de alarme. Prescrever conduta conforme avaliação médica e reavaliar em 48–72h se persistência ou piora.",
    origem: "template_clinico",
    aviso: "Rascunho estruturado automaticamente. Revisão e validação do médico são obrigatórias antes de salvar no prontuário.",
  };
}
