"use client";
// Sidebar lateral limpa no estilo Afya iClinic: fundo branco sólido,
// borda direita fina (#e2e8f0), item ativo em azul suave (#ebf4ff / #0066cc).
import Icon from "@/components/Icon";
import { useEffect, useState } from "react";

export type SidebarItem = { id: string; label: string; icon: string; badge?: number };

export default function ProfileSidebar({ title, items, active, onSelect, profileName, profileSubtitle, footer, action }: {
  title: string;
  items: SidebarItem[];
  active: string;
  onSelect: (id: string) => void;
  profileName: string;
  profileSubtitle: string;
  footer?: React.ReactNode;
  action?: (rail: boolean) => React.ReactNode;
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
      <div className={`flex items-center gap-2 px-2 pb-3 mb-2 border-b border-[#e2e8f0] ${rail ? "justify-center" : "justify-between"}`}>
        {!rail && (
          <strong className="font-display text-base font-semibold text-[#1e293b]">{title}</strong>
        )}
        <button
          type="button"
          onClick={close}
          aria-label={rail ? "Abrir menu lateral" : "Fechar menu lateral"}
          aria-expanded={!rail}
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border border-[#e2e8f0] bg-white text-[#475569] transition hover:bg-[#f1f5f9]"
        >
          {rail ? "›" : "‹"}
        </button>
      </div>
      <nav className="grid gap-0.5" aria-label={title}>
        {items.map((item) => {
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              aria-current={isActive ? "page" : undefined}
              onClick={() => { onSelect(item.id); setDrawer(false); }}
              className={`flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition ${rail ? "justify-center !px-0" : ""} ${
                isActive
                  ? "bg-[#ebf4ff] text-[#0066cc] font-semibold"
                  : "text-[#334155] font-medium hover:bg-[#f1f5f9] hover:text-[#0f172a]"
              }`}
            >
              <Icon name={item.icon} className="size-4 shrink-0" />
              {!rail && <span className="flex-1 truncate">{item.label}</span>}
              {!rail && !!item.badge && (
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${isActive ? "bg-white text-[#0066cc]" : "bg-[#0066cc] text-white"}`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {action && <div className="mt-4">{action(rail)}</div>}
      <div className="mt-auto pt-4 border-t border-[#e2e8f0]">
        {!rail && footer && <div className="px-2 pb-3 text-xs text-[#64748b]">{footer}</div>}
        <div className={`flex items-center gap-2.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] p-2.5 ${rail ? "justify-center !p-1.5" : ""}`}>
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#93c5fd] text-xs font-bold text-[#0f172a]">
            {initials}
          </span>
          {!rail && (
            <span className="min-w-0">
              <strong className="block truncate text-xs font-semibold text-[#1e293b]">{profileName}</strong>
              <span className="block truncate text-[11px] text-[#64748b]">{profileSubtitle}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="mb-4 flex items-center gap-3 lg:hidden">
        <button
          type="button"
          onClick={() => setDrawer(true)}
          aria-label="Abrir menu lateral"
          aria-expanded={drawer}
          className="grid size-9 cursor-pointer place-items-center rounded-md border border-[#cbd5e1] bg-white text-[#1e293b]"
        >
          <Icon name="menu" className="size-4" />
        </button>
        <strong className="font-display text-sm text-[#1e293b]">
          {items.find((i) => i.id === active)?.label ?? title}
        </strong>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setDrawer(false)}
            className="absolute inset-0 cursor-pointer bg-slate-900/35"
          />
          <aside className="overflow-y-auto bg-white border-r border-[#e2e8f0] absolute inset-y-0 left-0 w-[min(260px,82vw)] p-4">
            {nav(false, () => setDrawer(false))}
          </aside>
        </div>
      )}
      <aside className={`overflow-y-auto bg-white border border-[#e2e8f0] rounded-lg sticky top-20 hidden max-h-[calc(100dvh-6rem)] p-3.5 transition-[width] duration-200 lg:block ${collapsed ? "w-[68px]" : "w-[236px]"}`}>
        {nav(collapsed, () => setCollapsed(!collapsed))}
      </aside>
    </>
  );
}
