import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regressão da identidade sólida Afya: superfícies brancas puras,
// bordas finas, fundo cinza-neutro chapado e nenhum vidro/blur.
const css = readFileSync("src/app/globals.css", "utf8");
const ecg = readFileSync("src/components/EcgBackground.tsx", "utf8");
const sidebar = readFileSync("src/components/ProfileSidebar.tsx", "utf8");
const header = readFileSync("src/components/Header.tsx", "utf8");
const shift = readFileSync("src/components/ShiftPanel.tsx", "utf8");
const consulta = readFileSync("src/app/(telemedicina)/consulta/[id]/page.tsx", "utf8");

describe("design system sólido Afya", () => {
  it("mantém a paleta oficial no tema e no fundo chapado", () => {
    for (const v of [
      "--color-brand: #ce0058", "--color-brand-dark: #910048",
      "--color-brand-soft: #fff2f5", "--color-ink: #212322",
      "--color-support-blue: #0057b7", "--color-support-navy: #041e42",
      "background: #f5f6f8", "body.admin-body{background:#f5f6f8}",
    ]) expect(css).toContain(v);
    expect(css).not.toContain("radial-gradient");
    expect(css).not.toContain("background-attachment");
  });
  it("superfícies sólidas brancas com borda fina, sem blur", () => {
    for (const c of [".card", ".glass", ".glass-soft", ".liquid-glass", ".glass-card", ".glass-pill", ".glass-search", ".glass-segmented"])
      expect(css).toContain(c);
    expect(css).toContain("background:#ffffff");
    expect(css).toContain("border:1px solid #e5e7eb");
    expect(css).toContain("box-shadow:0 1px 3px rgba(4,30,66,0.04)");
    expect(css).toContain("border-radius:16px");
    expect(css).toContain("border-radius:9999px");
    expect(css).not.toContain("backdrop-filter");
    expect(css).not.toContain("--lg-");
  });
  it("botões, chip, input, tabela e rodapé sólidos", () => {
    expect(css).toContain("linear-gradient(135deg,#ce0058 0%,#910048 100%)");
    expect(css).toContain(".btn-ghost:hover{background:#fff2f5}");
    expect(css).toContain("background:#fff2f5; color:#910048; border:1px solid #fbd4da");
    expect(css).toContain(".input:focus{border-color:#ce0058");
    expect(css).toContain("table thead{background:#f8fafc");
    expect(css).toContain("footer{background:#041e42");
    expect(css).toContain(".tabular-nums");
    expect(css).toContain("@media print");
  });
  it("ECG desativado e sidebar/header/plantão sólidos", () => {
    expect(ecg).toContain("return null");
    expect(ecg).not.toContain("canvas");
    for (const src of [sidebar, header, shift]) {
      expect(src).toContain("bg-white");
      expect(src).toContain("border-[#e5e7eb]");
      expect(src).not.toContain("backdrop-blur");
      expect(src).not.toContain("liquid-glass");
    }
    expect(sidebar).toContain("bg-[#fff2f5] text-[#ce0058]");
  });
  it("sala de consulta sólida, vídeo navy e zero roxo", () => {
    expect(consulta).toContain("bg-[#041e42] aspect-video");
    expect(consulta).not.toMatch(/violet-|purple-|#6e25d4/);
    // Visão do profissional: cabeçalho só com a especialidade,
    // sem o nome do próprio médico.
    expect(consulta).toContain('myRole === "professional"');
    expect(consulta).toContain("specialtyById(apt.specialtyId)?.name");
  });
});
