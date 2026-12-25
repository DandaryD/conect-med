// Regras puras do painel administrativo (Etapa 1) — testáveis sem UI.
import type { AdminRole, Appointment, DemoState, Payment } from "./types";
import { splitPayment } from "./utils";

export const ADMIN_ROLE_LABEL: Record<AdminRole, string> = {
  superadmin: "Superadministrador", operations: "Administrador operacional",
  registration: "Analista de cadastro", finance: "Financeiro", support: "Suporte",
  manager: "Gestor", technical: "Responsável técnico",
};
export type Permission = "overview.view"|"professionals.view"|"professionals.approve"|"professionals.edit"|"patients.view"|"patients.edit"|"appointments.view"|"appointments.edit"|"support.view"|"support.reply"|"finance.view"|"audit.view"|"staff.manage"|"settings.manage"|"data.export";
const ALL: Permission[] = ["overview.view","professionals.view","professionals.approve","professionals.edit","patients.view","patients.edit","appointments.view","appointments.edit","support.view","support.reply","finance.view","audit.view","staff.manage","settings.manage","data.export"];
export const PERMISSIONS: Record<AdminRole, Permission[]> = {
  superadmin: ALL,
  operations: ["overview.view","professionals.view","professionals.edit","patients.view","patients.edit","appointments.view","appointments.edit","support.view"],
  registration: ["overview.view","professionals.view","professionals.approve","professionals.edit"],
  finance: ["overview.view","finance.view","data.export"],
  support: ["overview.view","patients.view","appointments.view","support.view","support.reply"],
  manager: ["overview.view","professionals.view","patients.view","appointments.view","finance.view","audit.view","data.export"],
  technical: ["overview.view","audit.view","settings.manage"],
};
export const can = (role: AdminRole, permission: Permission) => PERMISSIONS[role].includes(permission);
// Sem admin_role cadastrado, o admin atual (role=admin) atua como superadministrador.
// A autorização real continua no backend/RLS; isto só organiza a interface.
export const adminRoleOf = (user: { adminRole?: AdminRole } | null | undefined): AdminRole => user?.adminRole ?? "superadmin";

export const maskCpf = (cpf?: string) => {
  const d = (cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : "—";
};

export type Period = "today"|"7d"|"30d"|"month"|"custom";
export function inPeriod(iso: string, period: Period, from = "", to = "", now = new Date()) {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return false;
  if (period === "custom") return (!from || d >= new Date(from)) && (!to || d <= new Date(to + "T23:59:59"));
  const start = new Date(now);
  if (period === "today") start.setHours(0,0,0,0);
  else if (period === "7d") start.setDate(start.getDate() - 6);
  else if (period === "30d") start.setDate(start.getDate() - 29);
  else start.setDate(1);
  if (period !== "today") start.setHours(0,0,0,0);
  return d >= start && d <= now;
}

export function overviewMetrics(state: DemoState, period: Period, from = "", to = "") {
  const today = new Date().toISOString().slice(0, 10);
  const appts = state.appointments.filter((a) => inPeriod(a.createdAt, period, from, to));
  const paid = state.payments.filter((p) => p.status === "paid" && inPeriod(p.createdAt, period, from, to));
  const gross = paid.reduce((s, p) => s + p.amountCents, 0);
  const platform = paid.reduce((s, p) => s + splitPayment(p.amountCents).platformFeeCents, 0);
  return {
    patients: state.patients.length,
    activeProfessionals: state.professionals.filter((p) => p.approved && p.status !== "suspended" && p.status !== "inactive").length,
    pendingProfessionals: state.professionals.filter((p) => !p.approved && p.status !== "rejected").length,
    onlineProfessionals: state.professionals.filter((p) => p.approved && p.online).length,
    appointmentsToday: state.appointments.filter((a) => a.date === today && a.status !== "cancelled").length,
    inProgress: state.appointments.filter((a) => a.status === "in_progress").length,
    completed: appts.filter((a) => a.status === "completed").length,
    openTickets: state.tickets.filter((t) => !["resolved","closed"].includes(t.status)).length,
    grossCents: gross, platformCents: platform,
  };
}

/** Série diária simples para gráfico de barras (consultas criadas por dia). */
export function dailySeries(appointments: Appointment[], days = 7) {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (days - 1 - i));
    const key = d.toISOString().slice(0, 10);
    return { label: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      value: appointments.filter((a) => a.createdAt.slice(0, 10) === key).length };
  });
}
export const paymentTotals = (payments: Payment[]) => ({
  gross: payments.filter(p=>p.status==="paid").reduce((s,p)=>s+p.amountCents,0),
  refunded: payments.filter(p=>p.status==="refunded").reduce((s,p)=>s+p.amountCents,0),
});

// Fluxo de aprovação do profissional (testável sem UI). A RPC
// admin_set_professional_status é a única via de mudar status/aprovação;
// depois dela conferimos a linha no banco para não anunciar sucesso falso.
export interface ProfessionalStatusClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ error: { message?: string } | null }>;
  from(table: string): {
    select(cols: string): {
      eq(col: string, val: string): {
        maybeSingle(): PromiseLike<{ data: { status?: string; approved?: boolean } | null; error: { message?: string } | null }>;
      };
    };
  };
}
export async function setProfessionalStatusRemote(
  sb: ProfessionalStatusClient,
  professionalId: string,
  status: string,
  justification = "",
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await sb.rpc("admin_set_professional_status", {
    p_professional_id: professionalId, p_status: status, p_justification: justification,
  });
  if (error) return { ok: false, error: error.message ?? "erro desconhecido" };
  const { data, error: readError } = await sb.from("professionals")
    .select("status,approved").eq("id", professionalId).maybeSingle();
  if (readError || !data) return { ok: false, error: "status não confirmado no banco" };
  if (data.status !== status || Boolean(data.approved) !== (status === "approved")) {
    return { ok: false, error: "o banco não refletiu a alteração de status" };
  }
  return { ok: true };
}
