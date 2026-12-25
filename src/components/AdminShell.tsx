"use client";
// Casca exclusiva do painel administrativo, separada da telemedicina:
// sem cabeçalho/rodapé do paciente, sem ECG e sem plantão médico.
import Icon from "@/components/Icon";
import { updateState, useAppState } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { performSignOut } from "@/lib/sign-out";
import { ADMIN_LOGIN_PATH } from "@/lib/routes";

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { user } = useAppState();

  async function signOut() {
    // Superadministradora sai direto para /admin/entrar, com navegação
    // direta: router.replace + router.refresh travava o guard em
    // "Conferindo seu acesso…" (ver lib/sign-out.ts).
    await performSignOut({
      client: getSupabase(),
      loginPath: ADMIN_LOGIN_PATH,
      clearLocalUser: () =>
        updateState((s) => ({ ...s, user: null, notifications: [] })),
    });
  }

  return (
    <div className="admin-shell min-h-dvh">
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="liquid-glass glass-readable mx-auto flex h-16 max-w-[1680px] items-center gap-3 rounded-[32px] px-4 sm:px-6">
          <span className="grid size-9 shrink-0 place-items-center rounded-2xl bg-ink text-white">
            <Icon name="settings" className="size-5" />
          </span>
          <div className="min-w-0 leading-tight">
            <strong className="block truncate font-display text-lg font-extrabold">
              Connect Med <span className="text-brand">Administração</span>
            </strong>
            <span className="hidden text-xs text-slate-500 sm:block">Painel administrativo separado</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {user && <span className="hidden max-w-56 truncate text-sm font-semibold text-slate-600 md:block">{user.name}</span>}
            <button type="button" onClick={signOut}
              className="cursor-pointer rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand">
              Sair
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1680px] px-4">{children}</main>
    </div>
  );
}
