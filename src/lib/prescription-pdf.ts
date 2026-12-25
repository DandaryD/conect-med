import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { RECIPE_TYPE_LABELS, type Prescription } from "@/lib/prescriptions";
import { isTestSignature } from "@/lib/signature";

// PDF da prescrição gerado SEMPRE no servidor (pdf-lib). Sem storage
// configurado no projeto, o PDF assinado é regenerado de forma
// determinística a partir dos dados imutáveis (datas fixas = signedAt),
// e o SHA-256 dos bytes finais fica gravado na assinatura.

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function wrap(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = (line + " " + word).trim();
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

// pdf-lib com fonte padrão só aceita WinAnsi; troca o que não couber.
function safe(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

export interface PrescriptionPdfOptions {
  verifyBaseUrl: string;
  watermark?: string;
}

export async function generatePrescriptionPdf(
  prescription: Prescription,
  options: PrescriptionPdfOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const issuedAt = prescription.signedAt
    ? new Date(prescription.signedAt)
    : new Date(prescription.createdAt);
  doc.setTitle(`Connect Med — ${RECIPE_TYPE_LABELS[prescription.recipeType]}`);
  doc.setAuthor("Connect Med");
  doc.setCreator("Connect Med");
  doc.setProducer("Connect Med");
  doc.setCreationDate(issuedAt);
  doc.setModificationDate(issuedAt);

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const margin = 56;
  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin + 60) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };
  const draw = (text: string, size = 11, font = regular, gap = 16) => {
    for (const line of wrap(safe(text), Math.floor((pageWidth - margin * 2) / (size * 0.52)))) {
      ensureSpace(gap);
      page.drawText(line, { x: margin, y, size, font, color: rgb(0.09, 0.09, 0.16) });
      y -= gap;
    }
  };

  draw("Connect Med", 20, bold, 26);
  draw(RECIPE_TYPE_LABELS[prescription.recipeType], 13, bold, 20);
  y -= 6;
  draw(`Paciente: ${prescription.patientName ?? "—"}`);
  draw(`Profissional: ${prescription.professionalName} — ${prescription.council}`);
  draw(`Data de emissão: ${issuedAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`);
  if (prescription.cidCode) draw(`CID: ${prescription.cidCode}`);
  y -= 10;

  if (prescription.content && prescription.items.length === 0) {
    draw(prescription.content);
  }
  prescription.items.forEach((item, index) => {
    y -= 4;
    const title = [item.name, item.presentation].filter(Boolean).join(" — ");
    draw(`${index + 1}. ${title}`, 12, bold, 18);
    if (item.activeIngredient) draw(`Princípio ativo: ${item.activeIngredient}`, 10, regular, 14);
    draw(item.dosageText, 11, regular, 15);
    const details = [
      item.route && `Via: ${item.route}`,
      item.frequency && `Frequência: ${item.frequency}`,
      item.duration && `Duração: ${item.duration}`,
      item.quantity && `Quantidade: ${item.quantity}`,
      item.continuousUse && "Uso contínuo",
    ].filter(Boolean).join(" · ");
    if (details) draw(details, 10, regular, 14);
    if (item.instructions) draw(item.instructions, 10, regular, 14);
  });

  if (prescription.clinicalNotes) {
    y -= 10;
    draw("Orientações", 12, bold, 18);
    draw(prescription.clinicalNotes);
  }

  const testSignature = isTestSignature(prescription.signatureProvider);
  const footerLines = [
    prescription.status === "revoked"
      ? `PRESCRIÇÃO REVOGADA${prescription.revokedAt ? ` em ${new Date(prescription.revokedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}.`
      : null,
    options.watermark ?? null,
    testSignature ? "AMBIENTE DE TESTE — SEM VALIDADE JURÍDICA" : null,
    prescription.verificationCode
      ? `Código de verificação: ${prescription.verificationCode}`
      : null,
    prescription.verificationCode
      ? `Valide em ${options.verifyBaseUrl}/verificar/${prescription.verificationCode}`
      : null,
    "Documento gerado eletronicamente pelo Connect Med.",
  ].filter(Boolean) as string[];

  // Rodapé + QR de verificação (só status/autenticidade, sem conteúdo).
  const footerY = margin + footerLines.length * 13 + 8;
  if (prescription.verificationCode) {
    const qrPng = await QRCode.toBuffer(
      `${options.verifyBaseUrl}/verificar/${prescription.verificationCode}`,
      { type: "png", width: 160, margin: 1 },
    );
    const qr = await doc.embedPng(qrPng);
    page.drawImage(qr, { x: pageWidth - margin - 72, y: margin, width: 72, height: 72 });
  }
  let fy = Math.max(footerY, margin + 84);
  for (const line of footerLines) {
    page.drawText(safe(line), {
      x: margin, y: fy, size: 9,
      font: line.includes("TESTE") || line.includes("REVOGADA") || line.includes("RASCUNHO") ? bold : regular,
      color: rgb(0.35, 0.35, 0.45),
    });
    fy -= 13;
  }

  return doc.save({ useObjectStreams: false });
}
