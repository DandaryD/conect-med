import { describe, expect, it } from "vitest";
import { bookingStateLabel, canProfessionalAccept, freeSlots, slotToISO } from "@/lib/booking";

describe("grade de horários", () => {
  it("mostra horários livres e remove ocupados", () => {
    const slots = freeSlots("2999-01-01", ["09:00", "14:00"]);
    expect(slots).toContain("08:00");
    expect(slots).not.toContain("09:00");
    expect(slots).not.toContain("14:00");
    expect(slots.length).toBe(22);
  });
  it("remove horários que já passaram hoje", () => {
    const now = new Date("2026-12-25T15:00:00-03:00");
    const slots = freeSlots("2026-12-25", [], now);
    expect(slots[0]).toBe("15:30");
  });
  it("converte horário de São Paulo para ISO", () => {
    expect(slotToISO("2026-12-26", "09:00")).toBe("2026-12-26T12:00:00.000Z");
  });
});

describe("consulta agora", () => {
  it("médico só aceita depois do pagamento", () => {
    expect(canProfessionalAccept("urgent", "waiting", "pending")).toBe(false);
    expect(canProfessionalAccept("urgent", "waiting", "paid")).toBe(true);
    expect(canProfessionalAccept("scheduled", "waiting", "paid")).toBe(false);
  });
  it("rótulos deixam o pagamento explícito", () => {
    expect(bookingStateLabel("urgent", "waiting", "pending")).toBe("Aguardando pagamento");
    expect(bookingStateLabel("urgent", "waiting", "paid")).toContain("aguardando o médico aceitar");
    expect(bookingStateLabel("scheduled", "scheduled", "pending")).toBe("Aguardando pagamento");
  });
});
