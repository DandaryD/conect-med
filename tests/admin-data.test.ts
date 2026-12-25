import { describe, expect, it } from "vitest";
import { mapRemoteAdmin } from "../src/lib/admin-data";
import { purgeDemo, emptyState } from "../src/lib/store";

describe("produção sem demo", () => {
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
  it("sem linhas reais, listas vazias (nunca seed demo)", () => {
    const data = mapRemoteAdmin({});
    expect(data.professionals).toEqual([]);
    expect(data.patients).toEqual([]);
    expect(data.appointments).toEqual([]);
  });
  it("purgeDemo remove resíduo demo e preserva usuário real", () => {
    const state = { ...emptyState(),
      user: { id: "u1", name: "Lucas", email: "https.ddry@gmail.com", role: "admin" as const },
      professionals: [{ id: "prof-henrique", name: "Dr. Henrique Luz", specialtyId: "ginecologia",
        council: "CRM-CE 15.344", bio: "", rating: 4.9, reviews: 318, priceCents: 14900,
        approved: false, online: false, nextSlots: [] }],
      patients: [{ id: "pat-demo-1", name: "Paciente Demo", email: "paciente@demo.com",
        createdAt: "2026-12-24T00:00:00Z", status: "active" as const }],
    };
    const clean = purgeDemo(state);
    expect(clean.user?.email).toBe("https.ddry@gmail.com");
    expect(clean.professionals).toEqual([]);
    expect(clean.patients).toEqual([]);
  });
});
