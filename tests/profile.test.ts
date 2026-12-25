import { describe, expect, it } from "vitest";
import { fetchProfile, normalizeRole, panelHrefFor, userFromProfile, type ProfileClient } from "@/lib/profile";

const fake = (rpc: unknown, byId: unknown, byEmail: unknown): ProfileClient => ({
  rpc: async () => rpc as never,
  from: () => ({ select: () => ({
    eq: () => ({ maybeSingle: async () => byId as never }),
    ilike: () => ({ maybeSingle: async () => byEmail as never }),
  }) }),
});

describe("perfil pós-login", () => {
  it("admin vai para /admin", () => {
    expect(normalizeRole("admin")).toBe("admin");
    expect(panelHrefFor("admin")).toBe("/admin");
    expect(panelHrefFor("professional")).toBe("/profissional");
    expect(panelHrefFor("patient")).toBe("/paciente");
    expect(userFromProfile("1", "https.ddry@gmail.com", { name: "Lucas Dandary", role: "admin" }).role).toBe("admin");
  });
  it("usa a RPC my_profile", async () => {
    const p = await fetchProfile(fake({ data: [{ name: "Lucas", role: "admin" }], error: null }, null, null), "1", "a@b.com");
    expect(p?.role).toBe("admin");
  });
  it("RPC indisponível: cai para tabela por id/e-mail", async () => {
    const p = await fetchProfile(fake({ data: null, error: {} }, { data: null, error: null }, { data: { name: "Lucas", role: "admin" }, error: null }), "1", "a@b.com");
    expect(p?.role).toBe("admin");
  });
  it("erro em tudo: lança, nunca rebaixa para paciente", async () => {
    await expect(fetchProfile(fake({ data: null, error: {} }, { data: null, error: {} }, { data: null, error: {} }), "1", "a@b.com")).rejects.toThrow();
  });
  it("sem perfil e sem erro: null (paciente novo)", async () => {
    await expect(fetchProfile(fake({ data: [], error: null }, { data: null, error: null }, { data: null, error: null }), "1", "a@b.com")).resolves.toBeNull();
  });
});
