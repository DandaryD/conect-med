"use client";
import Link from "next/link";
import { useState } from "react";
import { updateState, useDemoState } from "@/lib/store";

// Cabeçalho com navegação, sino de notificações e estado de login (demo).
export default function Header() {
  const state = useDemoState();
  const [open, setOpen] = useState(false);
  const unread = state.notifications.filter((n) => !n.read).length;
  const panelHref = state.user?.role === "admin" ? "/admin" : state.user?.role === "professional" ? "/profissional" : "/paciente";

  return (
    <header className="sticky top-0 z-40 bg-white/85 backdrop-blur border-b border-violet-100">
      <div className="mx-auto max-w-6xl px-4 h-16 flex items-center gap-4">
        <Link href="/" className="flex items-center gap-2 font-display font-extrabold text-xl tracking-tight">
          <span className="grid place-items-center size-9 rounded-2xl bg-brand text-white text-lg">✚</span>
          conect<span className="text-brand">.MED</span>
        </Link>
        <nav className="hidden md:flex items-center gap-5 text-sm font-medium ml-4">
          <Link href="/especialidades" className="hover:text-brand">Especialidades</Link>
          <Link href="/agendar" className="hover:text-brand">Agendar consulta</Link>
          <Link href="/pronto-atendimento" className="hover:text-brand">Pronto atendimento</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {/* Sino de notificações */}
          <div className="relative">
            <button aria-label="Notificações" onClick={() => setOpen((v) => !v)}
              className="relative grid place-items-center size-10 rounded-full hover:bg-brand-soft cursor-pointer text-lg">
              🔔
              {unread > 0 && <span className="absolute -top-0.5 -right-0.5 grid place-items-center min-w-5 h-5 px-1 rounded-full bg-brand text-white text-[11px] font-bold">{unread}</span>}
            </button>
            {open && (
              <div className="absolute right-0 mt-2 w-80 card !p-3 max-h-96 overflow-auto">
                <div className="flex items-center justify-between px-2 py-1">
                  <strong className="text-sm">Notificações</strong>
                  <button className="text-xs text-brand font-semibold cursor-pointer"
                    onClick={() => updateState((s) => ({ ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }))}>
                    Marcar lidas
                  </button>
                </div>
                {state.notifications.length === 0 && <p className="text-sm text-slate-500 px-2 py-3">Nenhuma notificação.</p>}
                {state.notifications.map((n) => (
                  <Link key={n.id} href={n.href ?? "#"} onClick={() => setOpen(false)}
                    className={`block rounded-2xl px-3 py-2.5 hover:bg-brand-soft ${n.read ? "opacity-60" : ""}`}>
                    <p className="text-sm font-semibold">{n.title}</p>
                    <p className="text-sm text-slate-600">{n.body}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>
          {state.user ? (
            <>
              <Link href={panelHref} className="btn-ghost !px-4 !py-2 text-sm">Olá, {state.user.name.split(" ")[0]}</Link>
              <button className="text-sm font-medium text-slate-500 hover:text-brand cursor-pointer"
                onClick={() => updateState((s) => ({ ...s, user: null }))}>Sair</button>
            </>
          ) : (
            <>
              <Link href="/entrar" className="text-sm font-semibold hover:text-brand px-2">Entrar</Link>
              <Link href="/cadastrar" className="btn !px-5 !py-2.5 text-sm">Criar conta</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
