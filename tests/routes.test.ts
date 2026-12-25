import { describe, expect, it } from "vitest";
import { isAuthPath, isPublicPath, rolesForPath, safeNextPath } from "@/lib/routes";

describe("roteamento seguro por perfil", () => {
  it("cada painel aceita somente o próprio perfil", () => {
    expect(rolesForPath("/admin")).toEqual(["admin"]);
    expect(rolesForPath("/profissional")).toEqual(["professional"]);
    expect(rolesForPath("/paciente")).toEqual(["patient"]);
    expect(rolesForPath("/agendar")).toEqual(["patient"]);
    expect(rolesForPath("/pronto-atendimento")).toEqual(["patient"]);
    expect(rolesForPath("/sala-de-espera")).toEqual(["patient"]);
    expect(rolesForPath("/consulta/123")).toEqual(["patient", "professional"]);
  });

  it("APIs sensíveis também têm papel definido", () => {
    expect(rolesForPath("/api/admin/overview")).toEqual(["admin"]);
    expect(rolesForPath("/api/payments/checkout")).toEqual(["patient"]);
  });

  it("páginas públicas e de autenticação são separadas", () => {
    expect(isPublicPath("/")).toBe(true);
    expect(isPublicPath("/especialidades")).toBe(true);
    expect(isAuthPath("/entrar")).toBe(true);
    expect(isAuthPath("/cadastrar")).toBe(true);
    expect(isPublicPath("/admin")).toBe(false);
  });

  it("next nunca vira redirecionamento aberto nem acesso cruzado", () => {
    expect(safeNextPath("/paciente", "patient")).toBe("/paciente");
    expect(safeNextPath("/admin", "patient")).toBe("/paciente");
    expect(safeNextPath("/profissional", "admin")).toBe("/admin");
    expect(safeNextPath("https://exemplo.invalid/admin", "admin")).toBe("/admin");
    expect(safeNextPath("//exemplo.invalid", "patient")).toBe("/paciente");
    expect(safeNextPath("/entrar", "patient")).toBe("/paciente");
  });
});
