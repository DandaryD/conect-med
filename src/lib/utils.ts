// Utilidades puras (testáveis) do Connect Med.
export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const uid = (prefix = "id") =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/** Próximos N dias (ISO yyyy-mm-dd) a partir de hoje, para a grade de agendamento. */
export function nextDays(count: number, from = new Date()): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(from); d.setDate(d.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

export function formatDateBR(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
}

/** Taxa da plataforma (10%) e líquido do profissional, em centavos. */
export function splitPayment(amountCents: number) {
  const platformFeeCents = Math.round(amountCents * 0.1);
  return { platformFeeCents, professionalCents: amountCents - platformFeeCents };
}

export const STATUS_LABEL: Record<string, string> = {
  scheduled: "Agendada", waiting: "Na sala de espera", in_progress: "Em atendimento",
  completed: "Concluída", cancelled: "Cancelada",
  // waived (isenção de teste) é silencioso na tela: exibido como pago.
  pending: "Pendente", paid: "Pago", failed: "Falhou", refunded: "Estornado", waived: "Pago",
};
