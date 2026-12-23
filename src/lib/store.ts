"use client";
import { useEffect, useState } from "react";
import { PROFESSIONALS } from "./data";
import type { AppNotification, DemoState } from "./types";
import { uid } from "./utils";

// Estado demo persistido em localStorage. Com Supabase configurado,
// as API routes passam a ser a fonte de verdade (ver src/lib/supabase.ts).
const KEY = "conectmed:v1";
const EVENT = "conectmed:state";

function seed(): DemoState {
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
    notifications: [
      { id: uid("ntf"), title: "Bem-vindo ao conect.MED", body: "Modo demo ativo: explore agendamento, pronto atendimento e painéis.", read: false, createdAt: new Date().toISOString(), href: "/especialidades" },
    ],
  };
}

export function loadState(): DemoState {
  if (typeof window === "undefined") return seed();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...seed(), ...JSON.parse(raw) };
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

export function notify(title: string, body: string, href?: string) {
  const n: AppNotification = { id: uid("ntf"), title, body, read: false, createdAt: new Date().toISOString(), href };
  updateState((s) => ({ ...s, notifications: [n, ...s.notifications] }));
}

/** Hook reativo: qualquer página que salva o estado atualiza todas as outras (inclusive o sino). */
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
