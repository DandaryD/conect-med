import { describe, expect, it } from "vitest";
import { can, inPeriod, maskCpf, overviewMetrics } from "@/lib/admin";
import type { DemoState } from "@/lib/types";
describe("admin etapa 1", () => {
  it("permissões por função", () => { expect(can("support","support.reply")).toBe(true); expect(can("support","finance.view")).toBe(false); expect(can("registration","professionals.approve")).toBe(true); });
  it("mascara CPF", () => { expect(maskCpf("12345678901")).toBe("***.456.789-**"); expect(maskCpf()).toBe("—"); });
  it("período", () => { const now=new Date("2026-12-24T12:00:00"); expect(inPeriod("2026-12-24T10:00:00","today","","",now)).toBe(true); expect(inPeriod("2026-12-01T10:00:00","7d","","",now)).toBe(false); });
  it("métricas sem inventar receita", () => { const s={patients:[{id:"1"}],professionals:[{approved:true,online:true},{approved:false,online:false}],appointments:[],tickets:[{status:"open"}],payments:[{status:"paid",amountCents:10000,createdAt:new Date().toISOString()}]} as unknown as DemoState; const m=overviewMetrics(s,"30d"); expect(m.patients).toBe(1); expect(m.pendingProfessionals).toBe(1); expect(m.grossCents).toBe(10000); expect(m.platformCents).toBe(1000); });
});
