import { describe, expect, it } from "vitest";
import { buildSoapTemplateSummary, validateSoapEvolution } from "@/lib/soap";

describe("prontuário SOAP e resumo assistido", () => {
  it("bloqueia evolução totalmente vazia", () => {
    const res = validateSoapEvolution({ subjetivo: "  ", avaliacao: "", plano: "" });
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it("permite salvar quando há ao menos um campo clínico preenchido", () => {
    expect(validateSoapEvolution({ subjetivo: "Dor de garganta há 2 dias" }).ok).toBe(true);
    expect(validateSoapEvolution({ plano: "Hidratação e sintomáticos" }).ok).toBe(true);
  });

  it("sugere CID-10 coerente e inclui aviso de revisão médica obrigatória", () => {
    const summary = buildSoapTemplateSummary({
      reason: "Dor de garganta e febre baixa há 2 dias",
      specialtyName: "Clínica Geral",
    });
    expect(summary.cid10).toBe("J03.9");
    expect(summary.subjetivo).toContain("Dor de garganta");
    expect(summary.origem).toBe("template_clinico");
    expect(summary.aviso.toLowerCase()).toContain("obrigat");
  });
});
