import { describe, expect, it } from "vitest";
import {
  adminHostRedirectPath,
  authenticatedRedirectPath,
  isAdminHost,
  isAdminLoginPath,
  isAuthPath,
  isNoStorePath,
  isPublicPath,
  loginPathForPath,
  loginPathForRole,
  rolesForPath,
  safeNextPath,
  showEcgLine,
} from "@/lib/routes";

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
    expect(isAuthPath("/cadastrar/paciente")).toBe(true);
    expect(isAuthPath("/cadastrar/profissional")).toBe(true);
    expect(isPublicPath("/admin")).toBe(false);
  });

  it("next nunca vira redirecionamento aberto nem acesso cruzado", () => {
    expect(safeNextPath("/paciente", "patient")).toBe("/paciente");
    expect(safeNextPath("/admin", "patient")).toBe("/paciente");
    expect(safeNextPath("/profissional", "admin")).toBe("/admin");
    expect(safeNextPath("https://exemplo.invalid/admin", "admin")).toBe("/admin");
    expect(safeNextPath("//exemplo.invalid", "patient")).toBe("/paciente");
    expect(safeNextPath("/entrar", "patient")).toBe("/paciente");
    expect(safeNextPath("/", "admin")).toBe("/admin");
    expect(safeNextPath("/", "professional")).toBe("/profissional");
    expect(safeNextPath("/", "patient")).toBe("/paciente");
  });

  it("home logada redireciona cada perfil ao próprio painel", () => {
    expect(authenticatedRedirectPath("/", "admin")).toBe("/admin/entrar");
    expect(authenticatedRedirectPath("/", "professional")).toBe("/profissional");
    expect(authenticatedRedirectPath("/", "patient")).toBe("/paciente");
    expect(authenticatedRedirectPath("/entrar", "admin")).toBe("/admin/entrar");
    expect(authenticatedRedirectPath("/cadastrar", "patient")).toBe("/paciente");
    expect(authenticatedRedirectPath("/cadastrar/paciente", "professional")).toBe("/profissional");
    expect(authenticatedRedirectPath("/cadastrar/profissional", "patient")).toBe("/paciente");
    expect(authenticatedRedirectPath("/especialidades", "patient")).toBeNull();
    expect(authenticatedRedirectPath("/admin", "admin")).toBeNull();
  });

  it("login administrativo é separado do clínico", () => {
    expect(isAdminLoginPath("/admin/entrar")).toBe(true);
    expect(isAuthPath("/admin/entrar")).toBe(true);
    expect(rolesForPath("/admin/entrar")).toBeNull();
    expect(rolesForPath("/admin")).toEqual(["admin"]);
    expect(loginPathForPath("/admin")).toBe("/admin/entrar");
    expect(loginPathForPath("/paciente")).toBe("/entrar");
    expect(loginPathForPath("/profissional")).toBe("/entrar");
    expect(loginPathForRole("admin")).toBe("/admin/entrar");
    expect(loginPathForRole("patient")).toBe("/entrar");
    expect(loginPathForRole("professional")).toBe("/entrar");
    expect(authenticatedRedirectPath("/admin/entrar", "admin")).toBe("/admin");
    expect(authenticatedRedirectPath("/admin/entrar", "patient")).toBe("/paciente");
    expect(authenticatedRedirectPath("/admin/entrar", "professional")).toBe("/profissional");
    expect(authenticatedRedirectPath("/cadastrar", "admin")).toBe("/admin/entrar");
    expect(safeNextPath("/admin/entrar", "admin")).toBe("/admin");
    expect(safeNextPath("/admin", "patient")).toBe("/paciente");
    expect(isNoStorePath("/admin/entrar")).toBe(true);
    expect(showEcgLine("/admin/entrar")).toBe(false);
  });

  it("subdomínio admin.* só serve a administração", () => {
    expect(isAdminHost("admin.conectmed.com.br")).toBe(true);
    expect(isAdminHost("admin.conectmed.com.br:443")).toBe(true);
    expect(isAdminHost("conect-med.vercel.app")).toBe(false);
    expect(isAdminHost("conect-med-admin.vercel.app")).toBe(true);
    expect(adminHostRedirectPath("/", "admin.conectmed.com.br")).toBe("/admin/entrar");
    expect(adminHostRedirectPath("/entrar", "admin.conectmed.com.br")).toBe("/admin/entrar");
    expect(adminHostRedirectPath("/paciente", "admin.conectmed.com.br")).toBe("/admin/entrar");
    expect(adminHostRedirectPath("/admin", "admin.conectmed.com.br")).toBeNull();
    expect(adminHostRedirectPath("/admin/entrar", "admin.conectmed.com.br")).toBeNull();
    expect(adminHostRedirectPath("/api/admin/ops", "admin.conectmed.com.br")).toBeNull();
    expect(adminHostRedirectPath("/", "conect-med.vercel.app")).toBeNull();
  });

  it("linha do ECG só na home e no login; logado fica só a grade", () => {
    expect(showEcgLine("/")).toBe(true);
    expect(showEcgLine("/entrar")).toBe(true);
    for (const path of [
      "/admin", "/profissional", "/paciente", "/agendar",
      "/pronto-atendimento", "/sala-de-espera", "/consulta/123",
      "/cadastrar", "/cadastrar/paciente", "/cadastrar/profissional",
      "/especialidades", "/redefinir-senha", "/verificar/ABC123",
      null, undefined,
    ]) {
      expect(showEcgLine(path)).toBe(false);
    }
  });

  it("home, autenticação e áreas protegidas nunca vão para cache", () => {
    expect(isNoStorePath("/")).toBe(true);
    expect(isNoStorePath("/entrar")).toBe(true);
    expect(isNoStorePath("/admin")).toBe(true);
    expect(isNoStorePath("/profissional")).toBe(true);
    expect(isNoStorePath("/paciente")).toBe(true);
    expect(isNoStorePath("/consulta/123")).toBe(true);
    expect(isNoStorePath("/especialidades")).toBe(false);
  });
});
