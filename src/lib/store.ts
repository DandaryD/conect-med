"use client";
import { useEffect, useState } from "react";
import type { AppState, Professional } from "./types";

// Estado de sessão em memória, alimentado só pela autenticação real
// (Supabase Auth + public.users, sincronizado pelo Header e pelo login).
// Não existe modo demo nem seed fictício: consultas, profissionais e
// pagamentos vêm sempre do banco. O resíduo do antigo estado local é
// apagado do navegador na primeira leitura.
const LEGACY_KEY = "conectmed:v1";
const EVENT = "conectmed:state";

let current: AppState = emptyState();

export function emptyState(): AppState {
  return { user: null, professionals: [], appointments: [], payments: [],
    notifications: [], patients: [], tickets: [], audit: [] };
}

export function loadState(): AppState {
  if (typeof window !== "undefined") {
    try { localStorage.removeItem(LEGACY_KEY); } catch { /* navegador sem storage */ }
  }
  return current;
}

export function updateState(fn: (s: AppState) => AppState): AppState {
  current = fn(current);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT));
  return current;
}

export function notify(_title: string, _body: string, _href?: string) {
  // Notificações desativadas por enquanto (sem sino/contador/API).
  void _title; void _body; void _href;
}

/** Hook reativo do estado de sessão real. */
export function useAppState() {
  const [state, setState] = useState<AppState>(() => loadState());
  useEffect(() => {
    const sync = () => setState(loadState());
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return state;
}

/** Profissionais aprovados reais, vindos da API (banco com RLS). */
export function useApprovedProfessionals() {
  const [remote, setRemote] = useState<Professional[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => fetch("/api/professionals")
      .then((r) => r.json())
      .then((d) => { if (active) setRemote(Array.isArray(d.professionals) ? d.professionals : []); })
      .catch(() => { /* mantém a última lista; próxima rodada tenta de novo */ });
    load();
    // "Online agora" precisa ser tempo real: médico que entra/sai de
    // plantão aparece/some sem recarregar a página.
    const t = setInterval(load, 5000);
    return () => { active = false; clearInterval(t); };
  }, []);
  return remote;
}
