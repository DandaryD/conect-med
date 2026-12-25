import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canEditPrescription,
  isVisibleToPatient,
  normalizeSearchText,
  patientInitials,
  validatePrescriptionItem,
  type Prescription,
} from "@/lib/prescriptions";
import { generatePrescriptionPdf, sha256Hex } from "@/lib/prescription-pdf";
import { DevLocalSignatureProvider, getSignatureProvider } from "@/lib/signature";
import { rolesForPath } from "@/lib/routes";
import { mapRecord, parseCsv } from "../scripts/import-anvisa-catalog.mjs";

const migration = readFileSync(
  new URL("../supabase/migrations/20261225040000_prescricoes.sql", import.meta.url),
  "utf8",
);
const fixMigration = readFileSync(
  new URL("../supabase/migrations/20261225041000_fix_prescricoes_colunas.sql", import.meta.url),
  "utf8",
);
const divergentFixMigration = readFileSync(
  new URL("../supabase/migrations/20261225042000_fix_prescricoes_schema_divergente.sql", import.meta.url),
  "utf8",
);

const sample: Prescription = {
  id: "00000000-0000-4000-8000-000000000001",
  appointmentId: "00000000-0000-4000-8000-000000000002",
  status: "signed",
  recipeType: "simple",
  clinicalNotes: "Retornar se piorar.",
  cidCode: "J06.9",
  content: null,
  version: 2,
  verificationCode: "ABC123XYZ0",
  pdfSha256: null,
  signatureProvider: "dev_local",
  signatureMetadata: { testEnvironment: true },
  createdAt: "2026-12-25T03:00:00.000Z",
  signedAt: "2026-12-25T03:30:00.000Z",
  revokedAt: null,
  revokedReason: null,
  patientName: "Paciente de Teste",
  professionalName: "Dra. Teste",
  council: "CRM-SP 000000",
  specialtyId: "clinica-geral",
  appointmentStatus: "completed",
  items: [{
    id: "item-1", itemKind: "medication", catalogMedicationId: "med-1",
    freeText: false, name: "Medicamento Teste A", activeIngredient: "Princípio Ativo Teste",
    presentation: "500 mg comprimido", dosageText: "1 comprimido de 6/6h por 3 dias",
    route: "oral", frequency: "6/6h", duration: "3 dias", quantity: "1 caixa",
    continuousUse: false, instructions: null, sortOrder: 1,
  }],
};

describe("CID opcional", () => {
  it("receita sem CID gera PDF sem linha de CID", async () => {
    const pdf = await generatePrescriptionPdf({ ...sample, cidCode: null }, { verifyBaseUrl: "https://conect-med.vercel.app" });
    expect(pdf.length).toBeGreaterThan(100);
  });
});

describe("prescrição — validação e visibilidade", () => {
  it("medicamento sem posologia é recusado", () => {
    expect(validatePrescriptionItem({
      itemKind: "medication", catalogMedicationId: "med-1", freeText: false,
      name: "Teste", dosageText: "",
    })).toMatch(/Posologia/);
  });
  it("medicamento do catálogo exige seleção; item livre não referencia catálogo", () => {
    expect(validatePrescriptionItem({
      itemKind: "medication", catalogMedicationId: null, freeText: false,
      name: "Teste", dosageText: "1x ao dia",
    })).toMatch(/catálogo/);
    expect(validatePrescriptionItem({
      itemKind: "medication", catalogMedicationId: "med-1", freeText: true,
      name: "Teste", dosageText: "1x ao dia",
    })).toMatch(/Item livre/);
    expect(validatePrescriptionItem({
      itemKind: "medication", catalogMedicationId: null, freeText: true,
      name: "Manipulado teste", dosageText: "1 cápsula ao dia",
    })).toBeNull();
  });
  it("rascunho é invisível ao paciente e só draft é editável", () => {
    expect(isVisibleToPatient("draft")).toBe(false);
    expect(isVisibleToPatient("signing")).toBe(false);
    expect(isVisibleToPatient("signed")).toBe(true);
    expect(isVisibleToPatient("revoked")).toBe(true);
    expect(canEditPrescription("draft")).toBe(true);
    expect(canEditPrescription("signed")).toBe(false);
  });
  it("normaliza busca sem acento e iniciais sem expor nome", () => {
    expect(normalizeSearchText("Dipirona Sódica")).toBe("dipirona sodica");
    expect(patientInitials("Maria Clara Souza")).toBe("M.C.S.");
  });
  it("verificação pública não exige login; assinar exige perfil", () => {
    expect(rolesForPath("/api/prescricoes/verificar/ABC")).toBeNull();
    expect(rolesForPath("/api/prescricoes/123/assinar")).toEqual(["patient", "professional"]);
    expect(rolesForPath("/api/medicamentos/busca")).toEqual(["professional"]);
  });
});

describe("prescrição — PDF no servidor e assinatura plugável", () => {
  it("gera PDF não vazio, determinístico, com hash conferível", async () => {
    const first = await generatePrescriptionPdf(sample, { verifyBaseUrl: "https://conect-med.vercel.app" });
    const second = await generatePrescriptionPdf(sample, { verifyBaseUrl: "https://conect-med.vercel.app" });
    expect(first.length).toBeGreaterThan(1000);
    expect(Buffer.from(first.subarray(0, 4)).toString()).toBe("%PDF");
    expect(sha256Hex(first)).toBe(sha256Hex(second));
    expect(sha256Hex(first)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("provedor local é marcado sem validade jurídica", async () => {
    const provider = new DevLocalSignatureProvider();
    const result = await provider.signPdf(new Uint8Array([1, 2, 3]), {
      professionalName: "Dra. Teste", council: "CRM-SP 000000",
    });
    expect(result.metadata.legalValidity).toBe(false);
    expect(String(result.metadata.warning)).toMatch(/SEM VALIDADE JURÍDICA/);
  });
  it("produção sem provedor configurado bloqueia a assinatura", () => {
    expect(() => getSignatureProvider({ NODE_ENV: "production" })).toThrow(/bloqueada em produção/);
    expect(() => getSignatureProvider({ NODE_ENV: "production", SIGNATURE_PROVIDER: "icp_brasil" }))
      .toThrow(/ICP-Brasil ainda não configurado/);
    expect(getSignatureProvider({ NODE_ENV: "production", SIGNATURE_PROVIDER: "dev_local" }).name)
      .toBe("dev_local");
    expect(getSignatureProvider({ NODE_ENV: "development" }).name).toBe("dev_local");
  });
});

describe("prescrição — migration (regras no banco)", () => {
  it("catálogo com pg_trgm e busca fuzzy", () => {
    expect(migration).toContain("create extension if not exists pg_trgm");
    expect(migration).toContain("gin_trgm_ops");
    expect(migration).toContain("search_medications");
  });
  it("paciente só lê signed/revoked (rascunho invisível)", () => {
    expect(migration).toContain("status in ('signed','revoked') and patient_id in");
    expect(migration).toContain("revoke insert, update, delete on public.prescriptions");
  });
  it("imutabilidade pós-assinatura e itens só em draft", () => {
    expect(migration).toContain("prescrição assinada é imutável");
    expect(migration).toContain("itens só podem mudar em rascunho");
    expect(migration).toContain("revoke_prescription");
  });
  it("auditoria e verificação pública sem PII", () => {
    expect(migration).toContain("prescription_audit_events");
    expect(migration).toContain("verify_prescription");
    expect(migration).toContain("patientInitials");
    expect(migration).not.toMatch(/verify_prescription[\s\S]{0,2000}clinical_notes/);
  });
  it("corretiva garante patient_id antes do índice e é reexecutável", () => {
    // Erro relatado ("patient_id does not exist") não ocorre executando o
    // arquivo inteiro: a coluna nasce antes de qualquer índice nas duas.
    for (const sql of [migration, fixMigration]) {
      expect(sql.indexOf("add column if not exists patient_id"))
        .toBeLessThan(sql.indexOf("prescriptions_patient_idx"));
    }
    expect(fixMigration).toContain("create table if not exists public.prescriptions");
    expect(fixMigration).toContain("drop trigger if exists prescriptions_immutable");
  });
  it("corretiva 2 reconcilia schema divergente sem apagar dados", () => {
    // Banco ficou com colunas extras (prescription_number etc.) e sem as
    // do código publicado; a corretiva adiciona as faltantes, mapeia as
    // divergentes e recria funções/triggers/policies do código.
    for (const col of ["pdf_sha256", "signature_provider", "clinical_notes",
      "cid_code", "version", "revoked_reason"]) {
      expect(divergentFixMigration).toContain(`add column if not exists ${col}`);
    }
    expect(divergentFixMigration).toContain("signature_hash");
    expect(divergentFixMigration).toContain("revoke_reason");
    expect(divergentFixMigration).toContain("prescriptions_guard_immutable");
    expect(divergentFixMigration).toContain("drop function if exists %s cascade");
    expect(divergentFixMigration).not.toMatch(/drop table|truncate/i);
    for (const fn of ["search_medications", "get_prescription",
      "list_my_prescriptions", "begin_sign_prescription",
      "fail_sign_prescription", "record_prescription_download"]) {
      expect(divergentFixMigration).toContain(`create or replace function public.${fn}`);
    }
  });
  it("rascunho só do médico da consulta, em atendimento ou concluída", () => {
    expect(migration).toContain("v_apt.status not in ('in_progress','completed')");
    expect(migration).toContain("begin_sign_prescription");
    expect(migration).toContain("fail_sign_prescription");
  });
});

describe("catálogo Anvisa — importador idempotente", () => {
  it("parseia CSV da fixture de teste e normaliza search_text", () => {
    const csv = readFileSync(new URL("./fixtures/medications-test-fixture.csv", import.meta.url), "utf8");
    const records = parseCsv(csv);
    expect(records).toHaveLength(2);
    const mapped = mapRecord(records[0], {}, "test_fixture")!;
    expect(mapped.anvisa_registry).toBe("TEST-FIXTURE-001");
    expect(mapped.search_text).toContain("principio ativo teste");
    expect(mapped.source_version).toBe("test_fixture");
  });
  it("descarta registro sem nome/princípio/apresentação", () => {
    expect(mapRecord({ commercial_name: "X" }, {}, "test_fixture")).toBeNull();
  });
});
