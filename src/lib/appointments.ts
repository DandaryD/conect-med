"use client";
import { getSupabase } from "./supabase";
import type { Appointment } from "./types";

// Consultas reais do Supabase (RLS: paciente e profissional só veem as suas).
type Row = {
  id: string; specialty_id: string; starts_at: string; status: string;
  kind: "scheduled" | "urgent"; reason: string | null; created_at: string;
  payment_status?: string | null; amount_cents?: number | null;
  professional_id: string | null; // null enquanto a fila busca plantonista
  patients?: { users?: { name: string; email: string } | { name: string; email: string }[] } | null;
  professionals?: { council?: string | null; users?: { name: string } | { name: string }[] } | null;
};
const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined);

export function mapAppointment(row: Row): Appointment & { professionalName?: string; professionalCouncil?: string; amountCents?: number } {
  const starts = new Date(row.starts_at);
  const patient = one(row.patients?.users);
  return {
    id: row.id,
    patientName: patient?.name ?? "Paciente",
    patientEmail: patient?.email ?? "",
    professionalId: row.professional_id ?? "",
    professionalName: one(row.professionals?.users)?.name,
    professionalCouncil: row.professionals?.council ?? undefined,
    specialtyId: row.specialty_id,
    date: starts.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }),
    time: starts.toLocaleTimeString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }),
    status: row.status as Appointment["status"],
    reason: row.reason ?? "",
    kind: row.kind,
    createdAt: row.created_at,
    paymentStatus: (row.payment_status as Appointment["paymentStatus"]) ?? "pending",
    amountCents: row.amount_cents ?? undefined,
  };
}

const SELECT = "id,specialty_id,starts_at,status,kind,reason,created_at,payment_status,amount_cents,professional_id,patients(users(name,email)),professionals(council,users(name))";

export async function fetchMyAppointments(): Promise<(Appointment & { professionalName?: string; professionalCouncil?: string; amountCents?: number })[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("appointments").select(SELECT).order("starts_at", { ascending: true });
  if (error) throw new Error("Não foi possível carregar suas consultas.");
  return ((data ?? []) as unknown as Row[]).map(mapAppointment);
}

export async function createBooking(input: {
  professionalId: string; specialtyId: string; startsAtISO: string;
  kind: "scheduled" | "urgent"; reason: string; method: "pix" | "card";
}): Promise<{ id: string; paymentStatus: string }> {
  const sb = getSupabase();
  if (!sb) throw new Error("Entre com sua conta de paciente para marcar.");
  const { data, error } = await sb.rpc("create_booking", {
    p_professional_id: input.professionalId,
    p_specialty_id: input.specialtyId,
    p_starts_at: input.startsAtISO,
    p_kind: input.kind,
    p_reason: input.reason,
    p_method: input.method,
  });
  if (error) throw new Error(error.message || "Não foi possível reservar a consulta.");
  const id = data as string;
  // O banco decide: perfil isento nasce 'waived' e pula o checkout;
  // qualquer outro nasce 'pending'. Na dúvida, trata como pendente.
  const { data: row } = await sb.from("appointments")
    .select("payment_status").eq("id", id).maybeSingle();
  return { id, paymentStatus: (row?.payment_status as string) ?? "pending" };
}

/** Uma consulta real pelo id (sala de espera/consulta), com RLS de participante. */
export async function fetchAppointmentById(id: string) {
  const sb = getSupabase();
  if (!sb || !id) return null;
  const { data, error } = await sb.from("appointments").select(SELECT).eq("id", id).maybeSingle();
  if (error || !data) return null;
  return mapAppointment(data as unknown as Row);
}

/** Tenta abrir o checkout. Sem Mercado Pago ligado, retorna pendente sem cobrar. */
export async function startCheckout(input: {
  appointmentId: string; title: string; amountCents: number;
  method: "pix" | "card"; payerEmail: string;
}): Promise<{ checkoutUrl?: string; paymentPending: boolean; message?: string }> {
  const res = await fetch("/api/payments/checkout", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.checkoutUrl) return { checkoutUrl: data.checkoutUrl, paymentPending: false };
  if (res.status === 501) return { paymentPending: true, message: data.error };
  throw new Error(data.error ?? "Falha ao iniciar o pagamento. Nenhuma cobrança foi feita.");
}
