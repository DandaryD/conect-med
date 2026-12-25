import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAuthPath, panelHrefForRole, rolesForPath } from "@/lib/routes";
import type { Role } from "@/lib/types";

// Guarda de servidor: valida a sessão no Supabase Auth e o papel gravado em
// public.users. localStorage nunca concede acesso. Falha de perfil = fechado.
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  // Notificações desligadas por decisão do produto; demo nunca em produção.
  if (pathname === "/api/notifications" || pathname.startsWith("/api/notifications/")) {
    return NextResponse.json({ error: "Notificações desativadas." }, { status: 404 });
  }
  if (configured && (pathname.startsWith("/api/auth/demo") || pathname.startsWith("/api/appointments"))) {
    return NextResponse.json({ error: "Recurso indisponível em produção." }, { status: 404 });
  }

  const roles = rolesForPath(pathname);
  const authPage = isAuthPath(pathname);
  if (!configured || (!roles && !authPage)) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet: { name: string; value: string; options: CookieOptions }[]) => {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options));
        },
      },
    },
  );

  const redirect = (url: URL) => {
    const target = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => target.cookies.set(cookie));
    return target;
  };
  const deny = (status: number, error: string) =>
    pathname.startsWith("/api/")
      ? NextResponse.json({ error }, { status })
      : redirect(new URL(`/entrar?erro=${status === 401 ? "sessao" : "perfil"}`, request.url));

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    if (authPage) return response;
    if (pathname.startsWith("/api/")) return deny(401, "Autenticação obrigatória.");
    const login = new URL("/entrar", request.url);
    login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return redirect(login);
  }

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role,status")
    .eq("id", authData.user.id)
    .maybeSingle();
  const role = profile?.role as Role | undefined;
  const validRole = role === "admin" || role === "professional" || role === "patient";
  if (profileError || !validRole || profile?.status !== "active") {
    // Na tela de login, deixa o cliente encerrar a sessão inválida sem loop.
    if (authPage) return response;
    return deny(403, "Perfil sem acesso a esta área.");
  }

  if (authPage) return redirect(new URL(panelHrefForRole(role), request.url));
  if (roles && !roles.includes(role)) {
    if (pathname.startsWith("/api/")) return deny(403, "Perfil sem acesso a esta área.");
    const panel = new URL(panelHrefForRole(role), request.url);
    panel.searchParams.set("erro", "acesso");
    return redirect(panel);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)"],
};
