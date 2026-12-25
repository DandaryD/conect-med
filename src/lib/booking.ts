// Agendamento e consulta agora — regras puras compartilhadas.
// Grade padrão quando o profissional ainda não cadastrou disponibilidade:
// todos os dias, 08:00–19:30, consultas de 30 minutos (America/Sao_Paulo).
export const DEFAULT_SLOTS: string[] = Array.from({ length: 24 }, (_, i) => {
  const minutes = 8 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

/** Horários livres de um dia: grade menos ocupados e menos os que já passaram. */
export function freeSlots(dateISO: string, booked: string[] = [], now = new Date()): string[] {
  const todayISO = now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const nowTime = now.toLocaleTimeString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return DEFAULT_SLOTS.filter((slot) =>
    !booked.includes(slot) && (dateISO > todayISO || (dateISO === todayISO && slot > nowTime)));
}

/** Instante ISO do horário escolhido (fuso de São Paulo, UTC-3 sem horário de verão). */
export function slotToISO(dateISO: string, time: string): string {
  return new Date(`${dateISO}T${time}:00-03:00`).toISOString();
}

export type BookingKind = "scheduled" | "urgent";

/**
 * Único perfil isento de pagamento (regra permanente). Espelho da regra
 * do banco (create_booking/request_urgent_consultation conferem o e-mail
 * do usuário autenticado). A isenção é silenciosa: nenhuma tela menciona
 * gratuidade, teste ou valor zero.
 */
export const PAYMENT_EXEMPT_EMAIL = "lucasdpaulaferreira@gmail.com";
export function isPaymentExemptEmail(email?: string | null): boolean {
  return (email ?? "").trim().toLowerCase() === PAYMENT_EXEMPT_EMAIL;
}

/** Pagamento confirmado ou isenção permanente concedida no banco. */
export function isPaymentCleared(paymentStatus?: string): boolean {
  return paymentStatus === "paid" || paymentStatus === "waived";
}

/**
 * Estado exibido ao paciente/profissional. Consulta agora só chega ao
 * médico depois do pagamento confirmado (waiting + paid) ou liberada
 * para o perfil isento (waiting + waived).
 */
export function bookingStateLabel(kind: BookingKind, status: string, paymentStatus?: string): string {
  if (status === "cancelled") return "Cancelada";
  if (status === "completed") return "Concluída";
  if (status === "in_progress") return "Em atendimento";
  // Isenção de teste não aparece na tela: exibida como pagamento normal.
  const payment = paymentStatus === "waived" ? "paid" : paymentStatus;
  if (payment && !isPaymentCleared(payment)) return "Aguardando pagamento";
  if (kind === "urgent" && status === "waiting") return "Pago — aguardando o médico aceitar";
  if (status === "waiting") return "Na sala de espera";
  return "Agendada e paga";
}

/** O médico só aceita consulta agora paga/liberada e ainda aguardando. */
export function canProfessionalAccept(kind: BookingKind, status: string, paymentStatus?: string): boolean {
  return kind === "urgent" && status === "waiting" && isPaymentCleared(paymentStatus);
}
