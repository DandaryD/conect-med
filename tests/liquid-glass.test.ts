import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regressão do design system clínico limpo inspirado no Afya iClinic:
// fundo sólido #f8fafc, superfícies brancas #ffffff, bordas #e2e8f0,
// marca magenta #ce0058, UI azul clínica #0066cc/#ebf4ff e vermelho #c8102e.
const css = readFileSync("src/app/globals.css", "utf8");
const ecg = readFileSync("src/components/EcgBackground.tsx", "utf8");
const header = readFileSync("src/components/Header.tsx", "utf8");

describe("design system clínico Afya iClinic", () => {
  it("define os tokens oficiais de cor e superfícies sólidas", () => {
    expect(css).toContain("--color-brand: #0066cc");
    expect(css).toContain("--color-brand-soft: #ebf4ff");
    expect(css).toContain("--color-brand-magenta: #ce0058");
    expect(css).toContain("--color-danger: #c8102e");
    expect(css).toContain("background: #f8fafc");
    expect(css).toContain("border: 1px solid #e2e8f0");
  });

  it("não utiliza efeito Liquid Glass / backdrop-filter", () => {
    expect(css).not.toContain("backdrop-filter:");
    expect(css).not.toContain("--lg-opacity");
  });

  it("mantém o fundo sem animação ECG e barra superior plana", () => {
    expect(ecg).toContain("return null");
    expect(header).toContain("border-b border-[#e2e8f0]");
  });
});
