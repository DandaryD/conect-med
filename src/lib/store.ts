"use client";
import { useEffect, useState } from "react";
import { PROFESSIONALS } from "./data";
import type { DemoState } from "./types";
import { supabaseConfigured } from "./supabase";

// Estado local persistido em localStorage.
// REGRA: com Supabase configurado (produção), NENHUM dado demo entra aqui —
// seed vazio e resíduo demo antigo do navegador é purgado na leitura.
// Sem Supabase, seed demo completo e rotulado na interface.
const KEY = "conectmed:v1";
const EVENT = "conectmed:state";

export function emptyState(): DemoState {
  return { user: null, professionals: [], appointments: [], payments: [],
    notifications: [], patients: [], tickets: [], audit: [] };
}
const isDemoId = (id?: string) => !!id && /^(prof-|apt-demo|pay-demo|pat-demo|tkt-demo)/.test(id);
const isDemoEmail = (email?: string) => !!email && email.endsWith("@demo.com");
/** Remove qualquer resíduo do seed demo (produção nunca mistura demo com real). */
export function purgeDemo(state: DemoState): DemoState {
  return { ...state,
    user: state.user && isDemoEmail(state.user.email) ? null : state.user,
    professionals: state.professionals.filter((x) => !isDemoId(x.id) && !isDemoEmail(x.email)),
    appointments: state.appointments.filter((x) => !isDemoId(x.id) && !isDemoEmail(x.patientEmail)),
    payments: state.payments.filter((x) => !isDemoId(x.id) && x.provider !== "demo"),
    patients: state.patients.filter((x) => !isDemoId(x.id) && !isDemoEmail(x.email)),
    tickets: state.tickets.filter((x) => !isDemoId(x.id) && !isDemoEmail(x.requesterEmail)),
    notifications: [], // notificações desativadas: purga qualquer resíduo
  };
}

function seed(): DemoState {
  if (supabaseConfigured) return emptyState();
  const today = new Date().toISOString().slice(0, 10);
  return {
    user: null,
    professionals: PROFESSIONALS,
    appointments: [
      { id: "apt-demo-1", patientName: "Paciente Demo", patientEmail: "paciente@demo.com", professionalId: "prof-ana", specialtyId: "clinica-geral", date: today, time: "14:00", status: "scheduled", reason: "Dor de garganta há 3 dias", kind: "scheduled", createdAt: new Date().toISOString() },
      { id: "apt-demo-2", patientName: "Maria Exemplo", patientEmail: "maria@demo.com", professionalId: "prof-ana", specialtyId: "clinica-geral", date: today, time: "15:30", status: "scheduled", reason: "Renovação de receita", kind: "scheduled", createdAt: new Date().toISOString() },
    ],
    payments: [
      { id: "pay-demo-1", appointmentId: "apt-demo-1", amountCents: 8900, method: "pix", status: "paid", provider: "demo", createdAt: new Date().toISOString() },
    ],
    patients: [
      { id:"pat-demo-1", name:"Paciente Demo", email:"paciente@demo.com", phone:"(11) 90000-0001", cpf:"12345678901", createdAt:new Date().toISOString(), status:"active", plan:"Gratuito" },
      { id:"pat-demo-2", name:"Maria Exemplo", email:"maria@demo.com", phone:"(11) 90000-0002", cpf:"98765432100", createdAt:new Date().toISOString(), status:"active", plan:"Gratuito" },
    ],
    tickets: [
      { id:"tkt-demo-1", protocol:"SUP-0001", requesterName:"Paciente Demo", requesterEmail:"paciente@demo.com", requesterType:"patient", category:"Problemas no agendamento", subject:"Não consigo reagendar (demo)", description:"Chamado de demonstração local.", priority:"normal", status:"open", createdAt:new Date().toISOString(), updatedAt:new Date().toISOString(), messages:[] },
    ],
    audit: [],
    notifications: [],
  };
}

export function loadState(): DemoState {
  if (typeof window === "undefined") return seed();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const parsed=JSON.parse(raw); const base=seed();
      const merged={ ...base, ...parsed, notifications: [], patients:parsed.patients??base.patients, tickets:parsed.tickets??base.tickets, audit:parsed.audit??base.audit };
      return supabaseConfigured ? purgeDemo(merged) : merged; }
  } catch { /* estado corrompido: volta ao seed */ }
  return seed();
}

export function saveState(next: DemoState) {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function updateState(fn: (s: DemoState) => DemoState): DemoState {
  const next = fn(loadState());
  saveState(next);
  return next;
}

export function notify(_title: string, _body: string, _href?: string) {
  // Notificações desativadas por enquanto (sem sino/contador/API).
  // A função fica como ponto único para religar depois, sem gerar dados.
  void _title; void _body; void _href;
}

/** Hook reativo: qualquer página que salva o estado atualiza todas as outras. */
export function useDemoState() {
  const [state, setState] = useState<DemoState>(() => seed());
  useEffect(() => {
    const sync = () => setState(loadState());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  return state;
}

/** Profissionais aprovados reais (produção) ou demo (sem Supabase).
 *  É assim que o aprovado aparece na busca, agendamento e pronto
 *  atendimento em TODAS as especialidades que escolheu. */
export function useApprovedProfessionals() {
  const state = useDemoState();
  const [remote, setRemote] = useState<import("./types").Professional[] | null>(null);
  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    fetch("/api/professionals")
      .then((r) => r.json())
      .then((d) => { if (active) setRemote(Array.isArray(d.professionals) ? d.professionals : []); })
      .catch(() => { if (active) setRemote([]); });
    return () => { active = false; };
  }, []);
  if (!supabaseConfigured) return state.professionals.filter((p) => p.approved);
  return remote ?? [];
}
