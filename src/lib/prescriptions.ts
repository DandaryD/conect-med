// Prescrição médica: tipos e validação compartilhados (cliente/servidor).
// Prescrição é 100% manual: nenhum campo clínico é sugerido por IA; a
// referência de posologia vem do catálogo/bula e é revisada pelo médico.

export type RecipeType =
  | "simple" | "antimicrobial" | "special_control" | "notification"
  | "exam_request" | "certificate";
export type PrescriptionStatus = "draft" | "signing" | "signed" | "revoked" | "cancelled";
export type PrescriptionItemKind = "medication" | "exam" | "procedure" | "orientation";

export interface MedicationCatalogItem {
  id: string;
  commercial_name: string;
  active_ingredient: string;
  presentation: string;
  recipe_type: string;
  default_dosage_reference: string | null;
}

export interface PrescriptionItem {
  id: string;
  itemKind: PrescriptionItemKind;
  catalogMedicationId: string | null;
  freeText: boolean;
  name: string;
  activeIngredient: string | null;
  presentation: string | null;
  dosageText: string;
  route: string | null;
  frequency: string | null;
  duration: string | null;
  quantity: string | null;
  continuousUse: boolean;
  instructions: string | null;
  sortOrder: number;
}

export interface Prescription {
  id: string;
  appointmentId: string;
  status: PrescriptionStatus;
  recipeType: RecipeType;
  clinicalNotes: string | null;
  cidCode: string | null;
  content: string | null;
  version: number;
  verificationCode: string | null;
  pdfSha256: string | null;
  signatureProvider: string | null;
  signatureMetadata: Record<string, unknown>;
  createdAt: string;
  signedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  patientName: string | null;
  professionalName: string;
  council: string;
  specialtyId: string;
  appointmentStatus: string;
  items: PrescriptionItem[];
}

export interface PrescriptionSummary {
  id: string;
  appointmentId: string;
  status: PrescriptionStatus;
  recipeType: RecipeType;
  verificationCode: string | null;
  createdAt: string;
  signedAt: string | null;
  revokedAt: string | null;
  patientName: string | null;
  professionalName: string;
  council: string;
  itemsCount: number;
}

export const RECIPE_TYPE_LABELS: Record<RecipeType, string> = {
  simple: "Receita simples",
  antimicrobial: "Receita de antimicrobiano",
  special_control: "Receita de controle especial",
  notification: "Notificação de receita",
  exam_request: "Solicitação de exames",
  certificate: "Atestado / declaração",
};

export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function patientInitials(name: string | null | undefined): string {
  return (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}.`)
    .join("");
}

export interface NewPrescriptionItem {
  itemKind: PrescriptionItemKind;
  catalogMedicationId: string | null;
  freeText: boolean;
  name: string;
  activeIngredient?: string;
  presentation?: string;
  dosageText: string;
  route?: string;
  frequency?: string;
  duration?: string;
  quantity?: string;
  continuousUse?: boolean;
  instructions?: string;
}

/** Retorna a mensagem de erro, ou null se o item é válido. */
export function validatePrescriptionItem(item: NewPrescriptionItem): string | null {
  if (item.name.trim().length < 2) return "Informe o nome do item.";
  if (item.dosageText.trim().length < 2) {
    return item.itemKind === "medication"
      ? "Posologia é obrigatória e deve ser revisada pelo médico."
      : "Orientação do item é obrigatória.";
  }
  if (item.itemKind === "medication" && !item.freeText && !item.catalogMedicationId) {
    return "Selecione um medicamento do catálogo ou use item livre.";
  }
  if (item.freeText && item.catalogMedicationId) {
    return "Item livre não pode referenciar o catálogo.";
  }
  return null;
}

export function canEditPrescription(status: PrescriptionStatus): boolean {
  return status === "draft";
}

export function isVisibleToPatient(status: PrescriptionStatus): boolean {
  return status === "signed" || status === "revoked";
}
