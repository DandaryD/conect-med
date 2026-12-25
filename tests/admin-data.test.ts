import { describe, expect, it } from "vitest";
import { mapRemoteAdmin } from "../src/lib/admin-data";
import { emptyState } from "../src/lib/store";

describe("produção só com dados reais", () => {
  it("mapeia só linhas reais do Supabase", () => {
    const data = mapRemoteAdmin({
      users: [
        { id: "u1", name: "Lucas Dandary", email: "https.ddry@gmail.com", role: "admin" },
        { id: "u2", name: "Dra. Real", email: "real@clinica.com", role: "professional" },
      ],
      professionals: [{ id: "p1", user_id: "u2", specialty_id: "clinica-geral", specialty_ids: ["clinica-geral", "cardiologia"], council: "CRM-SP 1",
        price_cents: 15000, approved: false, online: false, status: "pending", created_at: "2026-12-24T00:00:00Z" }],
      patients: [], appointments: [], payments: [], support_tickets: [], support_messages: [], audit_logs: [],
    });
    expect(data.professionals).toHaveLength(1);
    expect(data.professionals[0].name).toBe("Dra. Real");
    expect(data.professionals[0].specialtyIds).toEqual(["clinica-geral", "cardiologia"]);
    expect(data.patients).toHaveLength(0);
  });
  it("sem linhas reais, listas vazias (nunca fictício)", () => {
    const data = mapRemoteAdmin({});
    expect(data.professionals).toEqual([]);
    expect(data.patients).toEqual([]);
    expect(data.appointments).toEqual([]);
  });
  it("estado de sessão nasce vazio, sem seed fictício", () => {
    const state = emptyState();
    expect(state.user).toBeNull();
    expect(state.professionals).toEqual([]);
    expect(state.patients).toEqual([]);
    expect(state.appointments).toEqual([]);
  });
});
