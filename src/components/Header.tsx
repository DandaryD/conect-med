"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { loadState, updateState } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";
import { performSignOut } from "@/lib/sign-out";
import { CLINICAL_LOGIN_PATH } from "@/lib/routes";
import type { User } from "@/lib/types";

export default function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const [verifiedUser, setVerifiedUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  const verify = useCallback(async () => {
    setChecking(true);
    const sb = getSupabase();
    if (!sb) { setVerifiedUser(null); setChecking(false); return; }
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user?.email) {
      setVerifiedUser(null);
      updateState((s) => ({ ...s, user: null }));
      setChecking(false);
      return;
    }
    try {
      const profile = await fetchProfile(sb as never, data.user.id, data.user.email);
      if (!profile) throw new Error("perfil ausente");
      const user = userFromProfile(data.user.id, data.user.email, profile);
      setVerifiedUser(user);
      if (pathname === "/") router.replace(panelHrefFor(user.role));
      const current = loadState().user;
      if (!current || current.id !== user.id || current.role !== user.role || current.name !== user.name) {
        updateState((s) => ({ ...s, user }));
      }
    } catch {
      setVerifiedUser(null);
      updateState((s) => ({ ...s, user: null }));
    } finally {
      setChecking(false);
    }
  }, [pathname, router]);

  useEffect(() => { void verify(); }, [verify, pathname]);
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setVerifiedUser(null);
        updateState((s) => ({ ...s, user: null }));
      }
      void verify();
    });
    return () => data.subscription.unsubscribe();
  }, [verify]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setVerifiedUser(null);
      setChecking(true);
      void verify();
      router.refresh();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [router, verify]);

  const user = verifiedUser;
  const panelHref = panelHrefFor(user?.role);
  const showUser = Boolean(user) && pathname !== "/" &&
    pathname !== "/entrar" && !pathname.startsWith("/cadastrar");
  const initials = (user?.name ?? "CM")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "CM";

  async function signOut() {
    setVerifiedUser(null);
    setChecking(false);
    await performSignOut({
      client: getSupabase(),
      loginPath: CLINICAL_LOGIN_PATH,
      clearLocalUser: () => updateState((s) => ({ ...s, user: null })),
    });
  }

  // Oculta a barra superior dentro da sala de teleconsulta (/consulta/[id]).
  if (pathname.startsWith("/consulta/")) return null;

  const isDoctor = user?.role === "professional";
  const isPatient = user?.role === "patient";

  return (
    <header className="sticky top-0 z-40 w-full bg-white border-b border-[#e2e8f0]">
      <nav
        aria-label="Navegação principal"
        className="mx-auto flex h-14 max-w-[1440px] items-center gap-6 px-4 sm:px-6"
      >
        <Link href={user ? panelHref : "/"} aria-label="Connect Med" className="flex shrink-0 items-center gap-1.5">
          <span className="font-display text-xl font-bold tracking-tight text-[#ce0058]">Connect</span>
          <span className="font-display text-xl font-extrabold tracking-tight text-[#1e293b]">MED</span>
        </Link>

        {showUser && isDoctor && (
          <div className="hidden md:flex items-center gap-1 text-sm font-medium text-[#334155]">
            <Link
              href="/profissional"
              className={`px-3 py-1.5 rounded-md transition ${pathname.startsWith("/profissional") ? "bg-[#ebf4ff] text-[#0066cc] font-semibold" : "hover:bg-[#f1f5f9]"}`}
            >
              Painel
            </Link>
            <Link
              href="/especialidades"
              className={`px-3 py-1.5 rounded-md transition ${pathname.startsWith("/especialidades") ? "bg-[#ebf4ff] text-[#0066cc] font-semibold" : "hover:bg-[#f1f5f9]"}`}
            >
              Especialidades
            </Link>
          </div>
        )}

        {showUser && isPatient && (
          <div className="hidden md:flex items-center gap-1 text-sm font-medium text-[#334155]">
            <Link
              href="/paciente"
              className={`px-3 py-1.5 rounded-md transition ${pathname === "/paciente" ? "bg-[#ebf4ff] text-[#0066cc] font-semibold" : "hover:bg-[#f1f5f9]"}`}
            >
              Painel
            </Link>
            <Link
              href="/agendar"
              className={`px-3 py-1.5 rounded-md transition ${pathname.startsWith("/agendar") ? "bg-[#ebf4ff] text-[#0066cc] font-semibold" : "hover:bg-[#f1f5f9]"}`}
            >
              Agenda
            </Link>
            <Link
              href="/pronto-atendimento"
              className={`px-3 py-1.5 rounded-md transition ${pathname.startsWith("/pronto-atendimento") ? "bg-[#ebf4ff] text-[#0066cc] font-semibold" : "hover:bg-[#f1f5f9]"}`}
            >
              Pronto-atendimento
            </Link>
          </div>
        )}

        <div className="ml-auto flex items-center gap-3">
          {showUser && user ? (
            <>
              <button
                type="button"
                className="cursor-pointer text-xs font-medium text-[#64748b] transition-colors hover:text-[#c8102e]"
                onClick={signOut}
              >
                Sair
              </button>
              <Link
                href={panelHref}
                title={user.name}
                className="grid size-9 place-items-center rounded-full bg-[#93c5fd] text-[#0f172a] text-xs font-bold hover:bg-[#60a5fa] transition"
              >
                {initials}
              </Link>
            </>
          ) : !checking && !user ? (
            <Link
              href="/entrar"
              aria-label="Entrar"
              className="rounded-lg bg-[#0066cc] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004c99] transition"
            >
              Entrar
            </Link>
          ) : null}
        </div>
      </nav>
    </header>
  );
}
