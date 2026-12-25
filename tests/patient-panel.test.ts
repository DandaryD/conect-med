import { describe, expect, it } from "vitest";
import {
  attachmentPath, connectionQuality, documentLabel, formatElapsed,
  patientDocuments, sanitizeFileName, validateAttachment,
} from "@/lib/patient-panel";

// Painel do paciente: anexo validado, caminho privado, documento só
// signed/revoked (nunca draft/signing), qualidade de conexão honesta.
describe("anexos do paciente", () => {
  it("aceita foto/PDF até 10 MB e recusa o resto", () => {
    expect(validateAttachment({ name: "lesao.jpg", type: "image/jpeg", size: 1024 })).toBeNull();
    expect(validateAttachment({ name: "exame.pdf", type: "application/pdf", size: 10 * 1024 * 1024 })).toBeNull();
    expect(validateAttachment({ name: "x.exe", type: "application/x-msdownload", size: 10 })).toMatch(/foto/);
    expect(validateAttachment({ name: "x.pdf", type: "application/pdf", size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
    expect(validateAttachment({ name: "x.pdf", type: "application/pdf", size: 0 })).toMatch(/vazio/);
  });
  it("caminho no storage privado é consulta/usuário/arquivo saneado", () => {
    expect(sanitizeFileName("Exame de Sangue (1).pdf")).toBe("Exame-de-Sangue-1-.pdf");
    expect(attachmentPath("apt-1", "user-1", "../../etc/passwd", "u1"))
      .toBe("apt-1/user-1/u1-..-..-etc-passwd");
  });
});

describe("documentos visíveis ao paciente", () => {
  it("descarta draft/signing/cancelled, mantém signed/revoked", () => {
    const docs = ["draft", "signing", "signed", "revoked", "cancelled"].map((status) => ({ status }));
    expect(patientDocuments(docs).map((d) => d.status)).toEqual(["signed", "revoked"]);
  });
  it("rótulos por tipo de documento", () => {
    expect(documentLabel("exam_request")).toMatch(/exames/);
    expect(documentLabel("certificate")).toMatch(/Atestado/);
    expect(documentLabel("simple")).toBe("Receita");
  });
});

describe("conexão e tempo", () => {
  it("qualidade pelo estado e RTT, sem inventar", () => {
    expect(connectionQuality("waiting").level).toBe("sem");
    expect(connectionQuality("connected", 80).level).toBe("boa");
    expect(connectionQuality("connected", 300).level).toBe("regular");
    expect(connectionQuality("connected", 900).level).toBe("fraca");
    expect(connectionQuality("connected", null).label).toBe("Conectado");
  });
  it("cronômetro mm:ss", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(754)).toBe("12:34");
  });
});
