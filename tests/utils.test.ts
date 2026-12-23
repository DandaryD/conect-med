import { describe, expect, it } from "vitest";
import { PROFESSIONALS, SPECIALTIES } from "@/lib/data";
import { formatBRL, isValidEmail, nextDays, splitPayment } from "@/lib/utils";

// Testes das regras puras e da integridade do catálogo demo.
describe("utils", () => {
  it("formata valores em BRL", () => {
    expect(formatBRL(8900)).toContain("89");
    expect(formatBRL(0)).toContain("0");
  });
  it("valida e-mails", () => {
    expect(isValidEmail("paciente@demo.com")).toBe(true);
    expect(isValidEmail("sem-arroba")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
  });
  it("gera próximos dias em ISO", () => {
    const days = nextDays(7, new Date("2026-12-23T12:00:00"));
    expect(days).toHaveLength(7);
    expect(days[0]).toBe("2026-12-23");
    expect(days[6]).toBe("2026-12-29");
  });
  it("divide pagamento: 10% plataforma, resto profissional", () => {
    expect(splitPayment(10000)).toEqual({ platformFeeCents: 1000, professionalCents: 9000 });
    const s = splitPayment(8900);
    expect(s.platformFeeCents + s.professionalCents).toBe(8900);
  });
});

describe("catálogo demo", () => {
  it("toda especialidade tem preço positivo", () => {
    expect(SPECIALTIES.length).toBeGreaterThanOrEqual(10);
    for (const s of SPECIALTIES) expect(s.priceCents).toBeGreaterThan(0);
  });
  it("todo profissional aponta para especialidade existente", () => {
    const ids = new Set(SPECIALTIES.map((s) => s.id));
    for (const p of PROFESSIONALS) expect(ids.has(p.specialtyId)).toBe(true);
  });
  it("existe profissional pendente para testar aprovação no admin", () => {
    expect(PROFESSIONALS.some((p) => !p.approved)).toBe(true);
    expect(PROFESSIONALS.some((p) => p.approved && p.online)).toBe(true);
  });
});
