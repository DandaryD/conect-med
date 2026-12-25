import type { Role } from "./types";

// Política única de roteamento. Middleware (servidor) e AuthGuard (cliente)
// usam exatamente esta tabela: nenhum perfil entra na área de outro.
const PAGE_RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/admin", roles: ["admin"] },
  { prefix: "/profissional", roles: ["professional"] },
  { prefix: "/paciente", roles: ["patient"] },
  { prefix: "/agendar", roles: ["patient"] },
  { prefix: "/pronto-atendimento", roles: ["patient"] },
  { prefix: "/sala-de-espera", roles: ["patient"] },
  { prefix: "/consulta", roles: ["patient", "professional"] },
];

const API_RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/api/admin", roles: ["admin"] },
  { prefix: "/api/payments/checkout", roles: ["patient"] },
  { prefix: "/api/appointments", roles: ["patient", "professional", "admin"] },
  { prefix: "/api/prescricoes", roles: ["patient", "professional"] },
  { prefix: "/api/medicamentos", roles: ["professional"] },
];

export const CLINICAL_LOGIN_PATH = "/entrar";
export const ADMIN_LOGIN_PATH = "/admin/entrar";
const AUTH_PATHS = [CLINICAL_LOGIN_PATH, ADMIN_LOGIN_PATH, "/cadastrar"];
const PUBLIC_PATHS = ["/", "/especialidades", "/redefinir-senha", "/verificar",
  "/api/health", "/api/specialties", "/api/professionals",
  "/api/prescricoes/verificar"];

function matches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function rolesForPath(pathname: string): Role[] | null {
  // Entrada administrativa é pública como tela de login; o papel é
  // conferido após autenticar. Sem esta exceção, /admin a protegeria.
  if (isAdminLoginPath(pathname)) return null;
  // Verificação pública da receita (QR Code): sem login, sem PII.
  if (matches(pathname, "/api/prescricoes/verificar")) return null;
  const rules = pathname.startsWith("/api/") ? API_RULES : PAGE_RULES;
  return rules.find((rule) => matches(pathname, rule.prefix))?.roles ?? null;
}

export function isAdminLoginPath(pathname: string) {
  return pathname === ADMIN_LOGIN_PATH;
}

export function isAdminAreaPath(pathname: string) {
  return matches(pathname, "/admin") && !isAdminLoginPath(pathname);
}

export function loginPathForPath(pathname: string) {
  return isAdminAreaPath(pathname) || isAdminLoginPath(pathname)
    ? ADMIN_LOGIN_PATH
    : CLINICAL_LOGIN_PATH;
}

export function loginPathForRole(role: Role) {
  return role === "admin" ? ADMIN_LOGIN_PATH : CLINICAL_LOGIN_PATH;
}

/**
 * Suporte a subdomínio administrativo (admin.*). Quando um domínio próprio
 * for ligado na Vercel, esse host serve somente a administração: qualquer
 * rota clínica cai na entrada administrativa separada. Sem domínio, a
 * rota /admin/entrar continua sendo a entrada oficial.
 */
export function isAdminHost(hostname: string | null | undefined) {
  if (!hostname) return false;
  const host = hostname.toLowerCase().split(":")[0];
  return host.startsWith("admin.") || host === "conect-med-admin.vercel.app";
}

export function adminHostRedirectPath(
  pathname: string,
  hostname: string | null | undefined,
): string | null {
  if (!isAdminHost(hostname)) return null;
  if (isAdminAreaPath(pathname) || isAdminLoginPath(pathname)) return null;
  if (matches(pathname, "/api/admin") || pathname === "/api/health") return null;
  return ADMIN_LOGIN_PATH;
}

export function isAuthPath(pathname: string) {
  return AUTH_PATHS.some((path) => matches(pathname, path));
}

export function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((path) => path === "/" ? pathname === "/" : matches(pathname, path));
}

export function isHomePath(pathname: string) {
  return pathname === "/";
}

/**
 * Linha animada do ECG só na home e na tela de login (decisão de Sudo).
 * Em qualquer outra tela — inclusive todas as logadas, de todos os
 * perfis — o fundo mantém apenas a grade quadriculada, sem a linha.
 */
export function showEcgLine(pathname: string | null | undefined) {
  return pathname === "/" || pathname === "/entrar";
}

/**
 * Rotas que nunca podem ser servidas a partir de cache do navegador.
 * Inclui a home: ela é pública para visitante, mas precisa validar a sessão
 * no servidor para não reabrir um atalho de perfil ao usar "voltar".
 */
export function isNoStorePath(pathname: string) {
  return isHomePath(pathname) || isAuthPath(pathname) || rolesForPath(pathname) !== null;
}

/**
 * Com sessão válida, home e telas de autenticação saem da tela de login.
 * Admin nunca usa a entrada clínica: de /entrar, /cadastrar ou da home ele
 * é mandado à entrada administrativa; paciente/profissional na entrada
 * administrativa voltam ao próprio painel.
 */
export function authenticatedRedirectPath(pathname: string, role: Role): string | null {
  if (isAdminLoginPath(pathname)) {
    return role === "admin" ? "/admin" : panelHrefForRole(role);
  }
  if (isHomePath(pathname) || isAuthPath(pathname)) {
    return role === "admin" ? ADMIN_LOGIN_PATH : panelHrefForRole(role);
  }
  return null;
}

export function panelHrefForRole(role: Role) {
  return role === "admin" ? "/admin" : role === "professional" ? "/profissional" : "/paciente";
}

/** Destino pós-login seguro: só caminho interno permitido para o papel. */
export function safeNextPath(value: string | null | undefined, role: Role): string {
  const fallback = panelHrefForRole(role);
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  let pathname: string;
  try {
    pathname = new URL(value, "https://connect-med.invalid").pathname;
  } catch {
    return fallback;
  }
  if (isHomePath(pathname) || isAuthPath(pathname)) return fallback;
  const roles = rolesForPath(pathname);
  if (roles) return roles.includes(role) ? value : fallback;
  return isPublicPath(pathname) ? value : fallback;
}
