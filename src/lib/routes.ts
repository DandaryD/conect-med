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

const AUTH_PATHS = ["/entrar", "/cadastrar"];
const PUBLIC_PATHS = ["/", "/especialidades", "/redefinir-senha", "/verificar",
  "/api/health", "/api/specialties", "/api/professionals",
  "/api/prescricoes/verificar"];

function matches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function rolesForPath(pathname: string): Role[] | null {
  // Verificação pública da receita (QR Code): sem login, sem PII.
  if (matches(pathname, "/api/prescricoes/verificar")) return null;
  const rules = pathname.startsWith("/api/") ? API_RULES : PAGE_RULES;
  return rules.find((rule) => matches(pathname, rule.prefix))?.roles ?? null;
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

/** Com sessão válida, home e telas de autenticação vão direto ao painel. */
export function authenticatedRedirectPath(pathname: string, role: Role): string | null {
  return isHomePath(pathname) || isAuthPath(pathname) ? panelHrefForRole(role) : null;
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
