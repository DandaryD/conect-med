import { describe, expect, it } from "vitest";
import {
  GLOBAL_WAIT_SECONDS, MAX_CONSECUTIVE_MISSES, OFFER_TTL_SECONDS,
  isEligibleForOffer, longestIdleFirst, offerSecondsLeft,
  sanitizeComplaintSummary, searchFeedback, shouldAutoPause,
  type ShiftCandidate,
} from "@/lib/dispatch";

const now = Date.parse("2026-12-25T12:00:00.000Z");
const candidate = (over: Partial<ShiftCandidate> = {}): ShiftCandidate => ({
  professionalId: "p1", isOnCall: true, isBusy: false,
  lastHeartbeatISO: new Date(now - 10_000).toISOString(),
  lastOfferAtISO: null, onCallSinceISO: new Date(now - 600_000).toISOString(),
  specialtyIds: ["clinica-geral"], hasPendingOffer: false,
  alreadyOfferedForThisConsultation: false, ...over,
});

describe("constantes do despacho", () => {
  it("oferta 25s, espera global 5min, pausa com 3 misses", () => {
    expect(OFFER_TTL_SECONDS).toBe(25);
    expect(GLOBAL_WAIT_SECONDS).toBe(300);
    expect(MAX_CONSECUTIVE_MISSES).toBe(3);
    expect(shouldAutoPause(2)).toBe(false);
    expect(shouldAutoPause(3)).toBe(true);
  });
});

describe("elegibilidade e fila sequencial", () => {
  it("só plantonista livre, com heartbeat fresco e da especialidade", () => {
    expect(isEligibleForOffer(candidate(), "clinica-geral", now)).toBe(true);
    expect(isEligibleForOffer(candidate({ isOnCall: false }), "clinica-geral", now)).toBe(false);
    expect(isEligibleForOffer(candidate({ isBusy: true }), "clinica-geral", now)).toBe(false);
    expect(isEligibleForOffer(candidate({ specialtyIds: ["pediatria"] }), "clinica-geral", now)).toBe(false);
    expect(isEligibleForOffer(
      candidate({ lastHeartbeatISO: new Date(now - 91_000).toISOString() }),
      "clinica-geral", now)).toBe(false);
  });
  it("médico nunca recebe duas ofertas nem a mesma consulta duas vezes", () => {
    expect(isEligibleForOffer(candidate({ hasPendingOffer: true }), "clinica-geral", now)).toBe(false);
    expect(isEligibleForOffer(
      candidate({ alreadyOfferedForThisConsultation: true }), "clinica-geral", now)).toBe(false);
  });
  it("longest-idle-first com rotação para o fim da fila", () => {
    const recent = candidate({ professionalId: "recente",
      lastOfferAtISO: new Date(now - 60_000).toISOString() });
    const idle = candidate({ professionalId: "ocioso",
      lastOfferAtISO: new Date(now - 3_600_000).toISOString() });
    const never = candidate({ professionalId: "nunca",
      onCallSinceISO: new Date(now - 1_800_000).toISOString() });
    expect(longestIdleFirst([recent, never, idle]).map((c) => c.professionalId))
      .toEqual(["ocioso", "nunca", "recente"]);
  });
});

describe("LGPD e contagem do servidor", () => {
  it("resumo da queixa sem CPF, telefone ou e-mail e com até 120 caracteres", () => {
    const summary = sanitizeComplaintSummary(
      `Dor no peito, CPF 123.456.789-09, tel 85999977525, email a@b.com ${"x".repeat(200)}`);
    expect(summary).not.toContain("123.456.789-09");
    expect(summary).not.toContain("85999977525");
    expect(summary).not.toContain("a@b.com");
    expect(summary.length).toBeLessThanOrEqual(120);
  });
  it("contagem usa o relógio do servidor, não o local", () => {
    // Servidor 10s à frente do cliente: restam 15s, não 25s.
    const receivedAt = now;
    const expiresAt = new Date(now + 25_000).toISOString();
    const serverNow = new Date(now + 10_000).toISOString();
    expect(offerSecondsLeft(expiresAt, serverNow, receivedAt, now)).toBe(15);
    expect(offerSecondsLeft(expiresAt, serverNow, receivedAt, now + 20_000)).toBe(0);
  });
  it("feedback de espera do paciente", () => {
    expect(searchFeedback(0, "pending")).toContain("Aguardando pagamento");
    expect(searchFeedback(1, "waived")).toContain("Chamando médico");
    expect(searchFeedback(3, "paid")).toContain("próximo plantonista");
  });
});
