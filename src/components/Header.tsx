"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadState, updateState, useDemoState } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";

// Cabeçalho flutuante do Connect Med: container arredondado translúcido com
// blur, logo própria à esquerda, navegação em pílulas e botão Entrar rosa.
const NAV_LINKS = [
  { href: "/cadastrar", label: "Para Empresas" },
  { href: "/cadastrar", label: "Profissionais" },
  { href: "/agendar", label: "Pacientes" },
];

export default function Header() {
  const state = useDemoState();
  const [open, setOpen] = useState(false);
  // Saída curta (120ms): o painel continua montado só durante o fechamento.
  const [closing, setClosing] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeNotifications = useCallback(() => {
    if (!open || closing) return;
    setClosing(true);
    closeTimer.current = setTimeout(() => { setOpen(false); setClosing(false); }, 120);
  }, [open, closing]);
  const toggleNotifications = () => {
    if (open && !closing) return closeNotifications();
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setClosing(false);
    setOpen(true);
  };
  // Fecha com Esc e clique fora do sino/painel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeNotifications(); };
    const onPointer = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) closeNotifications();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open, closeNotifications]);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);
  // Corrige sessão já aberta com papel errado (ex.: admin gravado como
  // paciente no localStorage): relê o perfil do Supabase e atualiza o
  // estado, para o botão "Olá" abrir o painel certo (/admin).
  useEffect(() => {
    const sb = getSupabase(); if (!sb) return;
    let alive = true;
    (async () => {
      const { data } = await sb.auth.getUser();
      if (!alive || !data.user?.email) return;
      try {
        const profile = await fetchProfile(sb as never, data.user.id, data.user.email);
        if (!alive || !profile) return;
        const user = userFromProfile(data.user.id, data.user.email, profile);
        const current = loadState().user;
        if (!current || current.id !== user.id || current.role !== user.role || current.name !== user.name) {
          updateState((s) => ({ ...s, user }));
        }
      } catch { /* mantém o estado atual; login mostra o erro */ }
    })();
    return () => { alive = false; };
  }, []);
  const unread = state.notifications.filter((n) => !n.read).length;
  const panelHref = panelHrefFor(state.user?.role);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
      <nav
        aria-label="Navegação principal"
        className="mx-auto flex h-16 max-w-7xl items-center gap-2 rounded-[32px] border border-white/40 bg-white/70 px-4 shadow-[0_0.602px_0.602px_-1.25px_rgba(77,110,130,0.07),0_2.289px_2.289px_-2.5px_rgba(77,110,130,0.06),0_10px_10px_-3.75px_rgba(77,110,130,0.03)] backdrop-blur-[8px] sm:px-6"
      >
        {/* Lado esquerdo: logo própria do Connect Med */}
        <Link href="/" aria-label="Connect Med — página inicial" className="flex shrink-0 items-center gap-2">
          <span className="grid size-9 place-items-center rounded-2xl bg-brand text-lg text-white">✚</span>
          <span className="font-display text-xl font-extrabold tracking-tight text-[rgb(16,39,64)]">
            Connect <span className="text-brand">Med</span>
          </span>
        </Link>

        {/* Lado direito: navegação principal + ações */}
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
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

          {/* Sino de notificações */}
          <div className="relative" ref={bellRef}>
            <button
              aria-label="Notificações"
              aria-haspopup="true"
              aria-expanded={open && !closing}
              onClick={toggleNotifications}
              className="pressable relative grid size-10 cursor-pointer place-items-center rounded-[19px] text-lg hover:bg-white"
            >
              🔔
              {unread > 0 && (
                <span key={unread} className="notif-badge absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">
                  {unread}
                </span>
              )}
            </button>
            {open && (
              <div className={`card absolute right-0 mt-3 max-h-96 w-80 overflow-auto !p-3 ${closing ? "notif-popover-exit" : "notif-popover"}`}>
                <div className="flex items-center justify-between px-2 py-1">
                  <strong className="text-sm">Notificações</strong>
                  <button
                    className="cursor-pointer text-xs font-semibold text-brand"
                    onClick={() => updateState((s) => ({ ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }))}
                  >
                    Marcar lidas
                  </button>
                </div>
                {state.notifications.length === 0 && <p className="px-2 py-3 text-sm text-slate-500">Nenhuma notificação.</p>}
                {state.notifications.map((n) => (
                  <Link
                    key={n.id}
                    href={n.href ?? "#"}
                    onClick={closeNotifications}
                    className={`block rounded-2xl px-3 py-2.5 hover:bg-brand-soft ${n.read ? "opacity-60" : ""}`}
                  >
                    <p className="text-sm font-semibold">{n.title}</p>
                    <p className="text-sm text-slate-600">{n.body}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {state.user ? (
            <>
              <Link
                href={panelHref}
                className="rounded-[19px] bg-[rgb(239,68,101)] px-5 py-2.5 font-sora text-sm font-semibold text-[rgb(250,252,255)] shadow-[0_1px_2px_rgba(0,0,0,0.27)] [text-shadow:1px_1px_2px_rgba(38,2,9,0.25)] pressable hover:bg-[rgb(224,52,86)]"
              >
                Olá, {state.user.name.split(" ")[0]}
              </Link>
              <button
                className="cursor-pointer px-1 text-sm font-medium text-[rgb(60,90,120)] transition-colors duration-150 hover:text-brand"
                onClick={async () => { await getSupabase()?.auth.signOut(); updateState((s) => ({ ...s, user: null })); }}
              >
                Sair
              </button>
            </>
          ) : (
            <Link
              href="/entrar"
              aria-label="Entrar"
              className="rounded-[19px] bg-[rgb(239,68,101)] px-6 py-2.5 font-sora text-sm font-semibold text-[rgb(250,252,255)] shadow-[0_1px_2px_rgba(0,0,0,0.27)] [text-shadow:1px_1px_2px_rgba(38,2,9,0.25)] pressable hover:bg-[rgb(224,52,86)]"
            >
              Entrar
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
