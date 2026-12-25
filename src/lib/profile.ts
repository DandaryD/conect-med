import type { AdminRole, Role, User } from "./types";

// Perfil pós-login: a leitura de public.users NÃO pode falhar em silêncio.
// Antes, qualquer erro/null na consulta virava "patient" e o administrador
// caía na área do paciente (nome = prefixo do e-mail). Agora tentamos, nesta
// ordem: RPC my_profile (security definer, ignora RLS), tabela por id e
// tabela por e-mail. Se tudo falhar com erro, lançamos — nada de rebaixar
// o papel silenciosamente.
export interface ProfileRow { name?: string | null; role?: string | null; admin_role?: string | null; email?: string | null; status?: string | null; }

export function normalizeRole(role: unknown): Role {
  return role === "admin" || role === "professional" ? role : "patient";
}
export function parseRole(role: unknown): Role | null {
  return role === "admin" || role === "professional" || role === "patient" ? role : null;
}
export function panelHrefFor(role: Role | undefined): string {
  return role === "admin" ? "/admin" : role === "professional" ? "/profissional" : "/paciente";
}
export function userFromProfile(id: string, email: string, profile: ProfileRow): User {
  const role = parseRole(profile.role);
  if (!role) throw new Error("Perfil com papel inválido.");
  if (profile.status && profile.status !== "active") throw new Error("Conta sem acesso ativo.");
  return {
    id,
    email: profile.email ?? email,
    name: profile.name?.trim() || email.split("@")[0],
    role,
    adminRole: role === "admin" ? ((profile.admin_role as AdminRole | null) ?? undefined) : undefined,
  };
}

// Cliente mínimo (estrutural) para testar sem Supabase real.
export interface ProfileClient {
  rpc(fn: string): PromiseLike<{ data: unknown; error: unknown }>;
  from(table: string): {
    select(cols: string): {
      eq(col: string, val: string): { maybeSingle(): PromiseLike<{ data: ProfileRow | null; error: unknown }> };
      ilike(col: string, val: string): { maybeSingle(): PromiseLike<{ data: ProfileRow | null; error: unknown }> };
    };
  };
}

export async function fetchProfile(sb: ProfileClient, id: string, email: string): Promise<ProfileRow | null> {
  const errors: unknown[] = [];
  const rpc = await sb.rpc("my_profile");
  if (!rpc.error) {
    const row = Array.isArray(rpc.data) ? (rpc.data[0] as ProfileRow | undefined) : (rpc.data as ProfileRow | null);
    if (row) return row;
  } else errors.push(rpc.error);

  const byId = await sb.from("users").select("name, role, admin_role, email, status").eq("id", id).maybeSingle();
  if (byId.data) return byId.data;
  if (byId.error) errors.push(byId.error);

  const byEmail = await sb.from("users").select("name, role, admin_role, email, status").ilike("email", email).maybeSingle();
  if (byEmail.data) return byEmail.data;
  if (byEmail.error) errors.push(byEmail.error);

  // Sem linha e sem erro = conta sem perfil (paciente novo). Com erro em
  // todas as vias, não inventamos papel: quem chama mostra o erro.
  if (errors.length === 3) throw new Error("Não foi possível ler seu perfil. Tente entrar novamente.");
  return null;
}
