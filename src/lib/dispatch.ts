// Plantão + despacho sequencial da consulta agora — regras puras.
// A fila de verdade vive no banco (migration 20261225021000): travas,
// longest-idle-first, timeouts e auditoria são transacionais no Postgres.
// Aqui ficam só as constantes/espelhos para a tela e os testes.

export const OFFER_TTL_SECONDS = 25;
export const GLOBAL_WAIT_SECONDS = 300;
export const HEARTBEAT_WINDOW_SECONDS = 90;
export const HEARTBEAT_INTERVAL_SECONDS = 10;
export const MAX_CONSECUTIVE_MISSES = 3;

export type RejectReason = "indisponivel_momento" | "fora_perfil" | "pausa";
export const REJECT_REASONS: { id: RejectReason; label: string }[] = [
  { id: "indisponivel_momento", label: "Indisponível no momento" },
  { id: "fora_perfil", label: "Fora do meu perfil" },
  { id: "pausa", label: "Pausar plantão" },
];

/**
 * Payload mínimo pré-aceite (LGPD): o médico da vez recebe só isto.
 * Nunca nome, CPF, telefone ou prontuário antes do aceite.
 */
export interface OfferPayload {
  offerId: string;
  appointmentId: string;
  specialtyId: string;
  complaintSummary: string;
  attemptNumber: number;
  /** Null = oferta persistente (único elegível): não expira. */
  expiresAt: string | null;
  isPersistent: boolean;
  serverNow: string;
}

/**
 * Único profissional elegível: a notificação fica aberta até o paciente
 * cancelar, o médico aceitar ou recusar explicitamente (sem 25s/5min).
 * Com 2+ elegíveis vale a fila sequencial normal. A regra de verdade é
 * do banco; aqui é o espelho para a tela/testes.
 */
export function shouldPersistOffer(eligibleCount: number): boolean {
  return eligibleCount === 1;
}

/** Resumo da queixa sanitizado: remove CPF/telefone/e-mail e corta em 120. */
export function sanitizeComplaintSummary(reason: string): string {
  return (reason ?? "")
    .replace(/[0-9]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9]{2}/g, "[removido]")
    .replace(/[0-9]{10,13}/g, "[removido]")
    .replace(/[^\s]+@[^\s]+/g, "[removido]")
    .trim()
    .slice(0, 120);
}

/**
 * Contagem regressiva sincronizada pelo servidor: usa o deslocamento
 * (serverNow - relógio local no recebimento), nunca só o relógio local.
 */
export function offerSecondsLeft(
  expiresAtISO: string,
  serverNowISO: string,
  receivedAtMs: number,
  nowMs: number,
): number {
  const serverNowMs = Date.parse(serverNowISO) + (nowMs - receivedAtMs);
  return Math.max(0, Math.ceil((Date.parse(expiresAtISO) - serverNowMs) / 1000));
}

export interface ShiftCandidate {
  professionalId: string;
  isOnCall: boolean;
  isBusy: boolean;
  lastHeartbeatISO: string | null;
  lastOfferAtISO: string | null;
  onCallSinceISO: string | null;
  specialtyIds: string[];
  hasPendingOffer: boolean;
  alreadyOfferedForThisConsultation: boolean;
}

/** Elegibilidade espelhada do SQL (heartbeat, plantão, especialidade...). */
export function isEligibleForOffer(
  candidate: ShiftCandidate,
  specialtyId: string,
  nowMs: number,
): boolean {
  if (!candidate.isOnCall || candidate.isBusy) return false;
  if (candidate.hasPendingOffer || candidate.alreadyOfferedForThisConsultation) return false;
  if (!candidate.specialtyIds.includes(specialtyId)) return false;
  if (!candidate.lastHeartbeatISO) return false;
  return nowMs - Date.parse(candidate.lastHeartbeatISO) <= HEARTBEAT_WINDOW_SECONDS * 1000;
}

/** Longest-idle-first: quem está há mais tempo sem oferta é chamado antes. */
export function longestIdleFirst<T extends ShiftCandidate>(candidates: T[]): T[] {
  const idleSince = (c: ShiftCandidate) =>
    Date.parse(c.lastOfferAtISO ?? c.onCallSinceISO ?? "1970-01-01T00:00:00.000Z");
  return [...candidates].sort((a, b) => idleSince(a) - idleSince(b));
}

export type ShiftState = "off" | "on_call" | "busy" | "paused_absence";

export function shiftStateLabel(state: ShiftState): string {
  switch (state) {
    case "on_call": return "De plantão — aguardando consultas";
    case "busy": return "Em atendimento";
    case "paused_absence": return "Plantão pausado por ausência";
    default: return "Fora de plantão";
  }
}

/** Depois de 3 alertas sem resposta o plantão pausa sozinho. */
export function shouldAutoPause(consecutiveMisses: number): boolean {
  return consecutiveMisses >= MAX_CONSECUTIVE_MISSES;
}

/** Texto de espera do paciente conforme a busca avança na fila. */
export function searchFeedback(
  attempts: number,
  paymentStatus: string,
  activeOfferPersistent = false,
  searchPersistent = false,
): string {
  if (paymentStatus !== "paid" && paymentStatus !== "waived") {
    return "Aguardando pagamento — o médico só é chamado depois da confirmação.";
  }
  if (activeOfferPersistent) {
    return "O único profissional disponível foi chamado — a notificação fica aberta para ele até você cancelar a busca.";
  }
  if (searchPersistent) {
    return "Busca aberta sem prazo, até você cancelar: chamamos um profissional assim que houver um disponível.";
  }
  if (attempts <= 1) return "Chamando médico disponível…";
  return "Aguardando próximo plantonista…";
}
