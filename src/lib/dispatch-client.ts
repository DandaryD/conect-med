"use client";
import { getSupabase } from "./supabase";
import type { OfferPayload, RejectReason } from "./dispatch";

// Cliente das RPCs de plantão/despacho. Nenhuma regra de fila mora aqui:
// elegibilidade, travas, timeouts e auditoria são do banco. O polling
// curto (2-5s) também aciona o sweeper persistente (sweep_dispatch).

export interface ShiftStatus {
  isOnCall: boolean;
  isBusy: boolean;
  consecutiveMisses: number;
  serverNow: string;
}

type ShiftRow = {
  is_on_call: boolean; is_busy: boolean;
  consecutive_misses: number; server_now: string;
};
const mapShift = (row: ShiftRow): ShiftStatus => ({
  isOnCall: Boolean(row.is_on_call),
  isBusy: Boolean(row.is_busy),
  consecutiveMisses: Number(row.consecutive_misses ?? 0),
  serverNow: row.server_now,
});

function requireSupabase() {
  const sb = getSupabase();
  if (!sb) throw new Error("Entre com sua conta para usar o plantão.");
  return sb;
}

export async function setDoctorShift(active: boolean): Promise<ShiftStatus> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("set_doctor_shift", { p_active: active });
  if (error) throw new Error(error.message || "Não foi possível mudar o plantão.");
  return mapShift((Array.isArray(data) ? data[0] : data) as ShiftRow);
}

export async function doctorHeartbeat(): Promise<ShiftStatus> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("doctor_heartbeat");
  if (error) throw new Error(error.message || "Heartbeat falhou.");
  return mapShift((Array.isArray(data) ? data[0] : data) as ShiftRow);
}

/** Oferta atual (payload mínimo, sem PII) ou null. Também roda o sweeper. */
export async function fetchMyOffer(): Promise<OfferPayload | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc("get_my_offer");
  if (error) throw new Error(error.message || "Não foi possível verificar ofertas.");
  const row = (Array.isArray(data) ? data[0] : data) as {
    offer_id: string; appointment_id: string; specialty_id: string;
    complaint_summary: string; attempt_number: number;
    expires_at: string | null; is_persistent?: boolean; server_now: string;
  } | null;
  if (!row) return null;
  return {
    offerId: row.offer_id,
    appointmentId: row.appointment_id,
    specialtyId: row.specialty_id,
    complaintSummary: row.complaint_summary ?? "",
    attemptNumber: Number(row.attempt_number ?? 1),
    expiresAt: row.expires_at ?? null,
    isPersistent: Boolean(row.is_persistent) || row.expires_at == null,
    serverNow: row.server_now,
  };
}

export async function acceptOffer(offerId: string): Promise<string> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("accept_offer", { p_offer_id: offerId });
  if (error) throw new Error(error.message || "Oferta expirada ou consulta já atendida.");
  return data as string;
}

export async function rejectOffer(offerId: string, reason?: RejectReason): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc("reject_offer", {
    p_offer_id: offerId, p_reason: reason ?? null,
  });
  if (error) throw new Error(error.message || "Não foi possível recusar.");
}

export async function requestUrgentConsultation(input: {
  specialtyId: string; reason: string; method: "pix" | "card";
}): Promise<{ appointmentId: string; paymentStatus: string; amountCents: number }> {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc("request_urgent_consultation", {
    p_specialty_id: input.specialtyId,
    p_reason: input.reason,
    p_method: input.method,
  });
  if (error) throw new Error(error.message || "Não foi possível pedir a consulta agora.");
  const row = (Array.isArray(data) ? data[0] : data) as {
    appointment_id: string; payment_status: string; amount_cents: number;
  };
  return {
    appointmentId: row.appointment_id,
    paymentStatus: row.payment_status,
    amountCents: Number(row.amount_cents ?? 0),
  };
}

export interface UrgentStatus {
  status: string;
  paymentStatus: string;
  endReason: string | null;
  professionalName: string | null;
  attempts: number;
  searchExpiresAt: string | null;
  searchPersistent: boolean;
  activeOfferPersistent: boolean;
  serverNow: string;
}

export async function fetchUrgentStatus(appointmentId: string): Promise<UrgentStatus | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc("get_urgent_status", {
    p_appointment_id: appointmentId,
  });
  if (error) throw new Error(error.message || "Não foi possível acompanhar a busca.");
  const row = (Array.isArray(data) ? data[0] : data) as {
    status: string; payment_status: string; end_reason: string | null;
    professional_name: string | null; attempts: number;
    search_expires_at: string | null; search_persistent?: boolean;
    active_offer_persistent?: boolean; server_now: string;
  } | null;
  if (!row) return null;
  return {
    status: row.status,
    paymentStatus: row.payment_status,
    endReason: row.end_reason,
    professionalName: row.professional_name,
    attempts: Number(row.attempts ?? 0),
    searchExpiresAt: row.search_expires_at,
    searchPersistent: Boolean(row.search_persistent),
    activeOfferPersistent: Boolean(row.active_offer_persistent),
    serverNow: row.server_now,
  };
}

export async function cancelUrgentSearch(appointmentId: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc("cancel_urgent_search", {
    p_appointment_id: appointmentId,
  });
  if (error) throw new Error(error.message || "Não foi possível cancelar a busca.");
}

export async function finishConsultation(appointmentId: string): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.rpc("finish_consultation", {
    p_appointment_id: appointmentId,
  });
  if (error) throw new Error(error.message || "Não foi possível finalizar a consulta.");
}
