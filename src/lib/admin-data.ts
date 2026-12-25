// Mapeamento das linhas reais do Supabase para o formato do painel admin.
// Produção (Supabase configurado) usa SOMENTE isto; o seed demo de
// src/lib/data.ts + store.ts só existe sem Supabase, rotulado na interface.
import type { DemoState } from "./types";

// Linha crua do PostgREST: colunas variam por tabela, mapeadas abaixo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export interface RemoteAdminRows {
  users?: Row[]; professionals?: Row[]; patients?: Row[]; appointments?: Row[];
  payments?: Row[]; support_tickets?: Row[]; support_messages?: Row[]; audit_logs?: Row[];
}

const councilOf = (p: Row) =>
  p.council || [p.council_type, p.council_state && p.council_number ? `${p.council_state} ${p.council_number}` : p.council_number]
    .filter(Boolean).join("-") || "—";

export function mapRemoteAdmin(rows: RemoteAdminRows): Omit<DemoState, "user" | "notifications"> {
  const users = new Map((rows.users ?? []).map((u) => [u.id, u]));
  const professionals = (rows.professionals ?? []).map((p) => {
    const u = users.get(p.user_id);
    return {
      id: p.id, name: u?.name ?? "Profissional sem nome", email: u?.email, phone: u?.phone ?? undefined,
      specialtyId: p.specialty_id, specialtyIds: Array.isArray(p.specialty_ids) && p.specialty_ids.length ? p.specialty_ids : [p.specialty_id].filter(Boolean), council: councilOf(p), bio: p.bio ?? "",
      rating: Number(p.rating ?? 0), reviews: Number(p.reviews ?? 0),
      priceCents: Number(p.price_cents ?? 0), approved: Boolean(p.approved),
      online: Boolean(p.online), nextSlots: [], category: p.category ?? undefined,
      status: p.status ?? (p.approved ? "approved" : "pending"),
      createdAt: p.created_at, modalities: ["video", "chat"], reviewNote: p.review_note ?? undefined,
    };
  });
  const patientRows = rows.patients ?? [];
  const seenPatientUsers = new Set(patientRows.map((p) => p.user_id));
  const patients = [
    ...patientRows.map((p) => {
      const u = users.get(p.user_id);
      return { id: p.id, name: u?.name ?? "Paciente sem nome", email: u?.email ?? "",
        phone: u?.phone ?? undefined, cpf: p.cpf ?? undefined,
        createdAt: p.created_at ?? u?.created_at ?? new Date().toISOString(),
        status: p.status ?? u?.status ?? "active", plan: "Gratuito" };
    }),
    // Conta de paciente criada no Auth sem linha em patients ainda aparece.
    ...(rows.users ?? []).filter((u) => u.role === "patient" && !seenPatientUsers.has(u.id))
      .map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone ?? undefined,
        cpf: undefined, createdAt: u.created_at ?? new Date().toISOString(),
        status: u.status ?? "active", plan: "Gratuito" })),
  ];
  const patientById = new Map(patientRows.map((p) => [p.id, p]));
  const appointments = (rows.appointments ?? []).map((a) => {
    const patient = patientById.get(a.patient_id);
    const u = patient ? users.get(patient.user_id) : undefined;
    const starts = new Date(a.starts_at);
    const pad = (n: number) => String(n).padStart(2, "0");
    return { id: a.id, patientName: u?.name ?? "Paciente", patientEmail: u?.email ?? "",
      professionalId: a.professional_id, specialtyId: a.specialty_id,
      date: `${starts.getFullYear()}-${pad(starts.getMonth() + 1)}-${pad(starts.getDate())}`,
      time: `${pad(starts.getHours())}:${pad(starts.getMinutes())}`,
      status: a.status === "no_show" ? "cancelled" : a.status,
      reason: a.reason ?? "", kind: a.kind ?? "scheduled", createdAt: a.created_at };
  });
  const payments = (rows.payments ?? []).map((p) => ({
    id: p.id, appointmentId: p.appointment_id, amountCents: Number(p.amount_cents ?? 0),
    method: p.method, status: p.status, provider: "mercado_pago" as const, createdAt: p.created_at,
  }));
  const messages = rows.support_messages ?? [];
  const tickets = (rows.support_tickets ?? []).map((t) => {
    const u = users.get(t.requester_id);
    return { id: t.id, protocol: t.protocol, requesterName: u?.name ?? "Usuário",
      requesterEmail: u?.email ?? "", requesterType: u?.role === "professional" ? "professional" as const : "patient" as const,
      category: t.category, subject: t.subject, description: t.description,
      priority: t.priority, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at,
      messages: messages.filter((m) => m.ticket_id === t.id).map((m) => ({
        author: users.get(m.author_id)?.name ?? "Suporte", body: m.body,
        internal: Boolean(m.internal), createdAt: m.created_at })) };
  });
  const audit = (rows.audit_logs ?? []).map((a) => ({
    id: a.id, actor: users.get(a.actor_id)?.email ?? a.actor_id ?? "admin",
    action: a.action, entity: a.entity ?? "", entityId: a.entity_id ?? "",
    justification: a.justification ?? a.metadata?.justification ?? "",
    result: a.result ?? "ok", createdAt: a.created_at,
  }));
  return { professionals, patients, appointments, payments, tickets, audit };
}
