"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { loadState, updateState, useDemoState } from "@/lib/store";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";
import type { User } from "@/lib/types";

// Cabeçalho: links institucionais (Para Empresas/Profissionais/Pacientes)
// aparecem SOMENTE para visitante. Com qualquer perfil logado, somem.
// Notificações/sino estão desativados por enquanto.
const NAV_LINKS = [
  { href: "/cadastrar", label: "Para Empresas" },
  { href: "/cadastrar", label: "Profissionais" },
  { href: "/agendar", label: "Pacientes" },
];

export default function Header() {
  const state = useDemoState();
  const router = useRouter();
  const pathname = usePathname();
  const [verifiedUser, setVerifiedUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(supabaseConfigured);

  const verify = useCallback(async () => {
    if (!supabaseConfigured) {
      const local = loadState().user;
      setVerifiedUser(local);
      setChecking(false);
      if (local && pathname === "/") router.replace(panelHrefFor(local.role));
      return;
    }
    setChecking(true);
    const sb = getSupabase();
    if (!sb) { setVerifiedUser(null); setChecking(false); return; }
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user?.email) {
      setVerifiedUser(null);
      updateState((s) => ({ ...s, user: null, notifications: [] }));
      setChecking(false);
      return;
    }
    try {
      const profile = await fetchProfile(sb as never, data.user.id, data.user.email);
      if (!profile) throw new Error("perfil ausente");
      const user = userFromProfile(data.user.id, data.user.email, profile);
      setVerifiedUser(user);
      // Defesa em profundidade: o middleware já redireciona a home logada no
      // servidor; se uma página restaurada do bfcache escapar, sai dela aqui
      // sem exibir atalho de perfil.
      if (pathname === "/") router.replace(panelHrefFor(user.role));
      const current = loadState().user;
      if (!current || current.id !== user.id || current.role !== user.role || current.name !== user.name) {
        updateState((s) => ({ ...s, user, notifications: [] }));
      }
    } catch {
      setVerifiedUser(null);
      updateState((s) => ({ ...s, user: null, notifications: [] }));
    } finally {
      setChecking(false);
    }
  }, [pathname, router]);

  useEffect(() => { void verify(); }, [verify, pathname]);
  useEffect(() => {
    if (!supabaseConfigured) setVerifiedUser(state.user);
  }, [state.user]);
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setVerifiedUser(null);
        updateState((s) => ({ ...s, user: null, notifications: [] }));
      }
      void verify();
    });
    return () => data.subscription.unsubscribe();
  }, [verify]);

  useEffect(() => {
    // "Voltar" pode restaurar a página do bfcache sem remontar o React.
    // Esconde qualquer usuário restaurado e revalida a sessão no servidor.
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

  const user = supabaseConfigured ? verifiedUser : state.user;
  const panelHref = panelHrefFor(user?.role);
  // Nunca mostra atalho de perfil na home nem nas telas de autenticação.
  const showUser = Boolean(user) && pathname !== "/" &&
    pathname !== "/entrar" && pathname !== "/cadastrar";

  async function signOut() {
    const sb = getSupabase();
    // Global revoga os refresh tokens da conta; local é a segunda tentativa
    // para limpar os cookies deste navegador se a rede falhar.
    const { error } = await sb?.auth.signOut({ scope: "global" }) ?? { error: null };
    if (error) await sb?.auth.signOut({ scope: "local" });
    updateState((s) => ({ ...s, user: null, notifications: [] }));
    setVerifiedUser(null);
    setChecking(false);
    router.replace("/entrar");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
      <nav
        aria-label="Navegação principal"
        className="mx-auto flex h-16 max-w-7xl items-center gap-2 rounded-[32px] border border-white/40 bg-white/70 px-4 shadow-[0_0.602px_0.602px_-1.25px_rgba(77,110,130,0.07),0_2.289px_2.289px_-2.5px_rgba(77,110,130,0.06),0_10px_10px_-3.75px_rgba(77,110,130,0.03)] backdrop-blur-[8px] sm:px-6"
      >
        <Link href={user ? panelHref : "/"} aria-label="Connect Med" className="flex shrink-0 items-center gap-2">
          <span className="grid size-9 place-items-center rounded-2xl bg-brand text-lg text-white">✚</span>
          <span className="font-display text-xl font-extrabold tracking-tight text-[rgb(16,39,64)]">
            Connect <span className="text-brand">Med</span>
          </span>
        </Link>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {!checking && !user && (
            <div className="hidden items-center md:flex">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="rounded-[19px] px-4 py-2.5 text-sm font-medium text-[rgb(60,90,120)] transition-colors duration-150 hover:bg-white hover:shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          )}

          {showUser && user ? (
            <>
              <Link
                href={panelHref}
                className="rounded-[19px] bg-[rgb(239,68,101)] px-5 py-2.5 font-sora text-sm font-semibold text-[rgb(250,252,255)] shadow-[0_1px_2px_rgba(0,0,0,0.27)] [text-shadow:1px_1px_2px_rgba(38,2,9,0.25)] pressable hover:bg-[rgb(224,52,86)]"
              >
                Olá, {user.name.split(" ")[0]}
              </Link>
              <button
                className="cursor-pointer px-1 text-sm font-medium text-[rgb(60,90,120)] transition-colors duration-150 hover:text-brand"
                onClick={signOut}
              >
                Sair
              </button>
            </>
          ) : !checking && !user ? (
            <Link
              href="/entrar"
              aria-label="Entrar"
              className="rounded-[19px] bg-[rgb(239,68,101)] px-6 py-2.5 font-sora text-sm font-semibold text-[rgb(250,252,255)] shadow-[0_1px_2px_rgba(0,0,0,0.27)] [text-shadow:1px_1px_2px_rgba(38,2,9,0.25)] pressable hover:bg-[rgb(224,52,86)]"
            >
              Entrar
            </Link>
          ) : null}
        </div>
      </nav>
    </header>
  );
}
