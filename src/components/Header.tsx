"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { loadState, updateState } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";
import { performSignOut } from "@/lib/sign-out";
import { CLINICAL_LOGIN_PATH } from "@/lib/routes";
import type { User } from "@/lib/types";

// Cabeçalho sem botões Para Empresas/Profissionais/Pacientes. A escolha do
// perfil fica nos dois botões da página principal e nas telas de cadastro.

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
      // Defesa em profundidade: o middleware já redireciona a home logada no
      // servidor; se uma página restaurada do bfcache escapar, sai dela aqui
      // sem exibir atalho de perfil.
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

  const user = verifiedUser;
  const panelHref = panelHrefFor(user?.role);
  // Nunca mostra atalho de perfil na home nem nas telas de autenticação.
  const showUser = Boolean(user) && pathname !== "/" &&
    pathname !== "/entrar" && !pathname.startsWith("/cadastrar");

  async function signOut() {
    setVerifiedUser(null);
    setChecking(false);
    // Paciente e médico saem direto para /entrar, com navegação direta:
    // router.replace + router.refresh travava o guard em
    // "Conferindo seu acesso…" (ver lib/sign-out.ts).
    await performSignOut({
      client: getSupabase(),
      loginPath: CLINICAL_LOGIN_PATH,
      clearLocalUser: () =>
        updateState((s) => ({ ...s, user: null })),
    });
  }

  // Dentro da sala de videochamada (/consulta/[id]), esconde a barra superior
  // para dar mais espaço ao vídeo, chat e prescrição (médico e paciente).
  if (pathname.startsWith("/consulta/")) return null;

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
      <nav
        aria-label="Navegação principal"
        className="liquid-glass glass-readable mx-auto flex h-16 max-w-7xl items-center gap-2 rounded-[32px] px-4 sm:px-6"
      >
        <Link href={user ? panelHref : "/"} aria-label="Connect Med" className="flex shrink-0 items-center gap-2">
          <span className="grid size-9 place-items-center rounded-2xl bg-brand text-white"><Icon name="plus" className="size-5" /></span>
          <span className="font-display text-xl font-extrabold tracking-tight text-[rgb(16,39,64)]">
            Connect <span className="text-brand">Med</span>
          </span>
        </Link>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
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
