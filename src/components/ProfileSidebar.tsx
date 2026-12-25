"use client";
// Sidebar lateral dos três perfis (paciente, profissional, admin), no
// estilo pedido: clara, bem arredondada, item ativo em tint magenta suave,
// perfil embaixo. Desktop: abre/fecha recolhendo para trilho de ícones.
// Mobile: gaveta lateral sobre o conteúdo, com fundo escurecido.
import Icon from "@/components/Icon";
import { useEffect, useState } from "react";

export type SidebarItem = { id: string; label: string; icon: string; badge?: number };

export default function ProfileSidebar({ title, items, active, onSelect, profileName, profileSubtitle, footer }: {
  title: string;
  items: SidebarItem[];
  active: string;
  onSelect: (id: string) => void;
  profileName: string;
  profileSubtitle: string;
  footer?: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const initials = profileName.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((p) => p[0]?.toUpperCase()).join("") || "CM";

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [drawer]);

  const nav = (rail: boolean, close: () => void) => (
    <div className="flex h-full flex-col">
      <div className={`flex items-center gap-2 px-2 pt-1 ${rail ? "justify-center" : "justify-between"}`}>
        {!rail && (
          <strong className="font-display leading-tight">Connect Med<br />
            <span className="text-brand text-sm">{title}</span></strong>
        )}
        <button type="button" onClick={close}
          aria-label={rail ? "Abrir menu lateral" : "Fechar menu lateral"}
          aria-expanded={!rail}
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-ink text-white transition hover:bg-brand">
          {rail ? "›" : "‹"}
        </button>
      </div>
      <nav className="mt-5 grid gap-1" aria-label={title}>
        {items.map((item) => {
          const isActive = active === item.id;
          return (
            <button key={item.id} type="button" title={item.label}
              aria-current={isActive ? "page" : undefined}
              onClick={() => { onSelect(item.id); setDrawer(false); }}
              className={`flex cursor-pointer items-center gap-3 rounded-full px-4 py-2.5 text-left text-sm font-semibold transition ${rail ? "justify-center !px-0" : ""} ${isActive ? "bg-[#fff2f5] text-[#ce0058]" : "text-[#75787b] hover:bg-[#fff2f5] hover:text-[#910048]"}`}>
              <Icon name={item.icon} className="size-5" />
              {!rail && <span className="flex-1">{item.label}</span>}
              {!rail && !!item.badge && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${isActive ? "bg-white text-[#ce0058]" : "bg-brand text-white"}`}>{item.badge}</span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="mt-auto pt-6">
        {!rail && footer && <div className="px-2 pb-4 text-xs text-slate-500">{footer}</div>}
        <div className={`flex items-center gap-3 rounded-[1.6rem] bg-[#fff2f5] border border-[#fbd4da] p-3 ${rail ? "justify-center !p-2" : ""}`}>
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-ink font-display text-sm font-extrabold text-white">{initials}</span>
          {!rail && (
            <span className="min-w-0">
              <strong className="block truncate text-sm">{profileName}</strong>
              <span className="block truncate text-xs text-slate-500">{profileSubtitle}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile: barra com botão que abre a gaveta lateral. */}
      <div className="mb-4 flex items-center gap-3 lg:hidden">
        <button type="button" onClick={() => setDrawer(true)} aria-label="Abrir menu lateral" aria-expanded={drawer}
          className="grid size-11 cursor-pointer place-items-center rounded-full bg-ink text-lg text-white shadow-lg shadow-black/20"><Icon name="menu" className="size-5" /></button>
        <strong className="font-display">{items.find((i) => i.id === active)?.label ?? title}</strong>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
          <button type="button" aria-label="Fechar menu" onClick={() => setDrawer(false)}
            className="absolute inset-0 cursor-pointer bg-black/40" />
          <aside className="overflow-y-auto bg-white border border-[#e5e7eb] shadow-[0_1px_3px_rgba(4,30,66,0.04)] absolute inset-y-3 left-3 w-[min(300px,86vw)] rounded-[2rem] p-4">
            {nav(false, () => setDrawer(false))}
          </aside>
        </div>
      )}
      {/* Desktop: lateral fixa que recolhe para trilho de ícones. */}
      <aside className={`overflow-y-auto bg-white border border-[#e5e7eb] shadow-[0_1px_3px_rgba(4,30,66,0.04)] sticky top-24 hidden max-h-[calc(100dvh-7rem)] rounded-[2rem] p-4 transition-[width] duration-300 lg:block ${collapsed ? "w-[76px]" : "w-[260px]"}`}>
        {nav(collapsed, () => setCollapsed(!collapsed))}
      </aside>
    </>
  );
}
