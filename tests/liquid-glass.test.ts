import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regressão do visual liquid glass pedido por Sudo: valores exatos,
// classes aplicadas e proteções de legibilidade/rolagem/posição.
const css = readFileSync("src/app/globals.css", "utf8");
const sidebar = readFileSync("src/components/ProfileSidebar.tsx", "utf8");
const shift = readFileSync("src/components/ShiftPanel.tsx", "utf8");

describe("liquid glass", () => {
  it("mantém as variáveis exatamente como especificadas", () => {
    for (const v of [
      "--lg-opacity: 0.00", "--lg-blur: 5.5px", "--lg-saturate: 200%",
      "--lg-brightness: 1.06", "--lg-contrast: 1.04",
      "--lg-border-intensity: 1.00", "--lg-specular: 1.00",
    ]) expect(css).toContain(v);
  });
  it("define as cinco classes e os raios pedidos", () => {
    for (const c of [".liquid-glass", ".glass-card", ".glass-pill", ".glass-search", ".glass-segmented"])
      expect(css).toContain(c);
    expect(css).toContain(".glass-card { border-radius: 24px; }");
    expect(css).toContain("border-radius: 9999px");
  });
  it("preserva legibilidade, rolagem e posição da sidebar/modal", () => {
    expect(css).toContain(".glass-readable");
    expect(css).toContain(".liquid-scroll{overflow-y:auto}");
    expect(css).toContain(".liquid-glass.sticky");
    expect(css).toContain(".glass-pill.fixed");
    expect(sidebar).toContain("liquid-glass glass-readable liquid-scroll");
    expect(shift).toContain("glass-pill glass-readable fixed");
  });
  it("cobre superfícies utilitárias, tabelas, rodapé e alertas", () => {
    for (const c of ['[class~="bg-white"]','[class~="bg-red-50"]','table thead','footer{','[role="alertdialog"]'])
      expect(css).toContain(c);
  });
});
