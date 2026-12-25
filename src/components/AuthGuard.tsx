"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";
import { updateState } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { ADMIN_LOGIN_PATH, CLINICAL_LOGIN_PATH } from "@/lib/routes";
import type { Role } from "@/lib/types";

// Segunda barreira no cliente: o conteúdo protegido só monta depois de
// conferir sessão + perfil. O middleware já barra no servidor; isto cobre
// troca de sessão, logout em outra aba e navegação interna.
export default function AuthGuard({ roles, children }: {
  roles: Role[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);
  const rolesKey = roles.join(",");

  useEffect(() => {
    let alive = true;
    const allowedRoles = rolesKey.split(",") as Role[];
    const loginPath = allowedRoles.length === 1 && allowedRoles[0] === "admin"
      ? ADMIN_LOGIN_PATH
      : CLINICAL_LOGIN_PATH;
    const clearLocalUser = () => updateState((s) => ({ ...s, user: null, notifications: [] }));

    // Saída da área protegida é navegação direta, nunca router.replace:
    // replace + refresh brigavam e o guard ficava travado em
    // "Conferindo seu acesso…" depois do logout. location.replace desmonta
    // a área protegida e não deixa o painel no histórico.
    const goToLogin = (suffix = "") => {
      if (window.location.pathname !== loginPath) {
        window.location.replace(`${loginPath}${suffix}`);
      }
    };

    async function verify() {
      setAllowed(false);
      const sb = getSupabase();
      if (!sb) return goToLogin("?erro=perfil");
      // Com timeout: se a conferência de sessão travar na rede, o guard não
      // pode ficar eternamente em "Conferindo seu acesso…". Vai para o
      // login do perfil; se a sessão ainda for válida, a tela de login
      // devolve o usuário ao painel.
      const result = await Promise.race([
        sb.auth.getUser(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
      ]);
      if (!alive) return;
      if (!result || result.error || !result.data.user?.email) {
        clearLocalUser();
        return goToLogin(`?next=${encodeURIComponent(pathname)}`);
      }
      const userId = result.data.user.id;
      const email = result.data.user.email;
      try {
        const profile = await fetchProfile(sb as never, userId, email);
        if (!alive) return;
        if (!profile) throw new Error("perfil ausente");
        const user = userFromProfile(userId, email, profile);
        updateState((s) => ({ ...s, user, notifications: [] }));
        if (!allowedRoles.includes(user.role)) {
          return router.replace(`${panelHrefFor(user.role)}?erro=acesso`);
        }
        setAllowed(true);
      } catch {
        await sb.auth.signOut();
        clearLocalUser();
        if (alive) goToLogin("?erro=perfil");
      }
    }

    void verify();

    // Bfcache: "voltar" depois de sair pode restaurar o DOM protegido sem
    // remontar. Fecha a área imediatamente e revalida antes de mostrar algo.
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setAllowed(false);
      void verify();
      router.refresh();
    };
    window.addEventListener("pageshow", onPageShow);

    const sb = getSupabase();
    const { data: listener } = sb?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setAllowed(false);
        clearLocalUser();
        // Logout (nesta aba ou em outra): direto para o login do perfil,
        // sem passar pelo roteador interno que travava o guard.
        goToLogin();
      }
    }) ?? { data: null };
    return () => {
      alive = false;
      window.removeEventListener("pageshow", onPageShow);
      listener?.subscription.unsubscribe();
    };
  }, [pathname, rolesKey, router]);

  if (!allowed) {
    return (
      <div className="py-16 max-w-md mx-auto card text-center" role="status">
        <h1 className="text-xl font-extrabold">Conferindo seu acesso…</h1>
        <p className="text-sm text-slate-600 mt-2">Validando sessão e perfil antes de abrir esta área.</p>
      </div>
    );
  }
  return <>{children}</>;
}
