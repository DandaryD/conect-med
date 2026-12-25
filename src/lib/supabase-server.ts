import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

// Cliente Supabase do servidor com a sessão do usuário (cookie).
// Sem service_role: RLS/RPCs decidem o acesso como o usuário logado.
export async function getSupabaseServer(): Promise<SupabaseClient | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet: { name: string; value: string; options: CookieOptions }[]) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options));
        } catch {
          // Route handler de leitura: o middleware renova a sessão.
        }
      },
    },
  }) as SupabaseClient;
}

export function publicBaseUrl(request: Request): string {
  return (
    process.env.PUBLIC_VERIFY_BASE_URL?.replace(/\/$/, "") ||
    new URL(request.url).origin
  );
}
