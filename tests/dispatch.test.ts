import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GLOBAL_WAIT_SECONDS, HEARTBEAT_INTERVAL_SECONDS, HEARTBEAT_WINDOW_SECONDS,
  MAX_CONSECUTIVE_MISSES, OFFER_TTL_SECONDS,
  isEligibleForOffer, longestIdleFirst, offerSecondsLeft,
  sanitizeComplaintSummary, searchFeedback, shouldAutoPause, shouldPersistOffer,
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
    expect(searchFeedback(1, "waived", true, true)).toContain("único profissional");
    expect(searchFeedback(1, "waived", true, true)).toContain("até você cancelar");
    expect(searchFeedback(2, "paid", false, true)).toContain("sem prazo");
  });
  it("só um elegível mantém a notificação; 0 ou 2+ seguem a fila normal", () => {
    expect(shouldPersistOffer(1)).toBe(true);
    expect(shouldPersistOffer(0)).toBe(false);
    expect(shouldPersistOffer(2)).toBe(false);
  });
});

describe("migration request_urgent_consultation (regressão ambiguous)", () => {
  // RETURNS TABLE (payment_status, amount_cents) conflita com as colunas
  // de appointments se a checagem não qualificar com alias (ap.*) —
  // foi o erro "column reference payment_status is ambiguous" em produção.
  const read = (name: string) =>
    readFileSync(join(process.cwd(), "supabase/migrations", name), "utf8");
  it("checagem de busca em andamento usa colunas qualificadas", () => {
    for (const file of [
      read("20261225021000_plantao_despacho_fila.sql"),
      read("20261225022400_fix_request_urgent_ambiguous.sql"),
    ]) {
      // Só o corpo de request_urgent_consultation (outras funções sem
      // RETURNS TABLE payment_status podem usar a coluna sem alias).
      const start = file.indexOf("function public.request_urgent_consultation");
      const sql = file.slice(start, file.indexOf("$$;", start));
      expect(sql).toContain("ap.payment_status in ('pending','paid','waived')");
      expect(sql).not.toMatch(/^\s+and payment_status in/m);
    }
  });
});

describe("plantão em tempo real (regressão: janela não abria)", () => {
  const readSrc = (path: string) =>
    readFileSync(join(process.cwd(), path), "utf8");
  it("heartbeat bem dentro da janela de elegibilidade", () => {
    expect(HEARTBEAT_INTERVAL_SECONDS).toBeLessThanOrEqual(10);
    expect(HEARTBEAT_INTERVAL_SECONDS * 3).toBeLessThan(HEARTBEAT_WINDOW_SECONDS);
  });
  it("provider do plantão vive no layout (todas as telas), não numa seção", () => {
    const layout = readSrc("src/app/(telemedicina)/layout.tsx");
    expect(layout).toContain("ShiftProvider");
    expect(layout).not.toContain("<ShiftPanel />");
    expect(readSrc("src/app/(telemedicina)/profissional/page.tsx")).toContain("ShiftSidebarButton");
    const panel = readSrc("src/components/ShiftPanel.tsx");
    // Polling da oferta incondicional de 1s + Realtime como gatilho.
    expect(panel).toContain("setInterval(() => { void poll(); }, 1000)");
    expect(panel).toContain("postgres_changes");
    expect(panel).toContain("consultation_offers");
    // Erro de heartbeat/polling aparece, não é engolido em silêncio.
    expect(panel).not.toContain(".catch(() => {})");
  });
  it("migration reconcilia ocupado travado, online verdadeiro e Realtime", () => {
    const sql = readSrc("supabase/migrations/20261225050000_plantao_tempo_real.sql");
    expect(sql).toContain("online_professional_ids");
    expect(sql).toContain("alter publication supabase_realtime add table public.consultation_offers");
    expect(sql).toContain("ap.status = 'in_progress'");
    expect(sql).toContain("ap.payment_status in ('paid','waived')");
  });
});

describe("único profissional: notificação persistente", () => {
  const readSrc = (path: string) =>
    readFileSync(join(process.cwd(), path), "utf8");
  const sql = readSrc(
    "supabase/migrations/20261225053000_unico_profissional_notificacao_persistente.sql");
  it("migration: oferta persistente sem expiração e busca sem prazo", () => {
    expect(sql).toContain("search_persistent boolean not null default false");
    expect(sql).toContain("is_persistent boolean not null default false");
    expect(sql).toContain("alter column expires_at drop not null");
    expect(sql).toContain("v_persistent := v_count = 1");
    expect(sql).toContain("search_persistent = true, search_expires_at = null");
    // Sweeper nunca expira/conta miss de oferta persistente.
    expect(sql).toContain("where status = 'pending' and not is_persistent");
    expect(sql).toContain("expires_at is not null and expires_at <= now()");
    // Outro elegível entra: volta 25s/300s; sobrou só ele: persiste.
    expect(sql).toContain("expires_at = now() + interval '25 seconds'");
    expect(sql).toContain("search_expires_at = now() + interval '300 seconds'");
    expect(sql).toContain("v_other_count = 0");
    // Aceite sem expiração e recusa explícita redistribui.
    expect(sql).toContain("v_offer.expires_at is not null and v_offer.expires_at <= now()");
    expect(sql).toContain("perform public.dispatch_next_doctor(v_appointment_id)");
  });
  it("modal fica aberto sem contagem e atualiza se a oferta mudar de tipo", () => {
    const panel = readSrc("src/components/ShiftPanel.tsx");
    expect(panel).toContain("Aguardando sua resposta");
    expect(panel).toContain("único profissional disponível agora");
    expect(panel).toContain("current.isPersistent === next.isPersistent");
    expect(panel).toContain("!offer.isPersistent && secondsLeft === 0");
  });
});
