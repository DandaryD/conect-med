"use client";
import { getSupabase } from "./supabase";
import { isVisibleToPatient, type PrescriptionSummary } from "./prescriptions";

// Painel do paciente (sala + portal). Regras puras testáveis + leituras reais
// do Supabase com RLS. O paciente NUNCA vê rascunho (draft/signing), notas
// clínicas internas, CID ou sugestão de IA: documentos são filtrados aqui
// de novo (defesa em profundidade) além da RLS/RPC no banco.

export const ATTACHMENT_BUCKET = "consulta-anexos";
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const ATTACHMENT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "application/pdf": "pdf",
};

export interface AttachmentMeta { name: string; type: string; size: number }

/** Valida anexo do paciente (foto de lesão, exame em PDF, receita antiga). */
export function validateAttachment(file: AttachmentMeta): string | null {
  if (!ATTACHMENT_TYPES[file.type]) return "Envie apenas foto (JPG, PNG ou WebP) ou PDF.";
  if (file.size <= 0) return "Arquivo vazio.";
  if (file.size > ATTACHMENT_MAX_BYTES) return "Arquivo maior que 10 MB.";
  return null;
}

/** Nome seguro para o caminho no storage privado (sem acento/espaço/path). */
export function sanitizeFileName(name: string): string {
  const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return (base || "anexo").slice(0, 80);
}

/**
 * Caminho no bucket privado: <consulta>/<usuário>/<uuid>-<nome>.
 * A RLS do storage confere os dois primeiros segmentos (participante da
 * consulta e dono do envio); sem URL pública, download só por URL assinada.
 */
export function attachmentPath(appointmentId: string, userId: string, fileName: string, uuid: string): string {
  return `${appointmentId}/${userId}/${uuid}-${sanitizeFileName(fileName)}`;
}

/** Só signed/revoked chegam ao paciente — draft/signing são descartados. */
export function patientDocuments<T extends { status: string }>(docs: T[]): T[] {
  return docs.filter((d) => isVisibleToPatient(d.status as never));
}

export function documentLabel(recipeType: string): string {
  switch (recipeType) {
    case "exam_request": return "Solicitação de exames";
    case "certificate": return "Atestado / declaração";
    case "antimicrobial": return "Receita de antimicrobiano";
    case "special_control": return "Receita de controle especial";
    case "notification": return "Notificação de receita";
    default: return "Receita";
  }
}

/** Qualidade da conexão a partir do estado WebRTC + RTT (ms), se houver. */
export function connectionQuality(status: string, rttMs?: number | null): { label: string; level: "boa" | "regular" | "fraca" | "sem" } {
  if (status === "ended") return { label: "Encerrada", level: "sem" };
  if (status !== "connected") return { label: status === "connecting" ? "Conectando…" : "Aguardando conexão", level: "sem" };
  if (rttMs == null) return { label: "Conectado", level: "boa" };
  if (rttMs <= 150) return { label: `Boa (${Math.round(rttMs)} ms)`, level: "boa" };
  if (rttMs <= 400) return { label: `Regular (${Math.round(rttMs)} ms)`, level: "regular" };
  return { label: `Fraca (${Math.round(rttMs)} ms)`, level: "fraca" };
}

export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export interface PatientAttachment {
  id: string; appointmentId: string; fileName: string; mimeType: string;
  sizeBytes: number; createdAt: string; mine: boolean;
}

/** Anexos da consulta (RLS: só participantes). Erro = estado verdadeiro. */
export async function listAttachments(appointmentId?: string): Promise<PatientAttachment[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("Sessão não encontrada.");
  const { data: auth } = await sb.auth.getUser();
  let q = sb.from("consultation_attachments")
    .select("id,appointment_id,uploader_id,file_name,mime_type,size_bytes,created_at")
    .order("created_at", { ascending: false });
  if (appointmentId) q = q.eq("appointment_id", appointmentId);
  const { data, error } = await q;
  if (error) throw new Error("Anexos ainda não estão disponíveis neste servidor.");
  return (data ?? []).map((r) => ({
    id: r.id as string, appointmentId: r.appointment_id as string,
    fileName: r.file_name as string, mimeType: r.mime_type as string,
    sizeBytes: r.size_bytes as number, createdAt: r.created_at as string,
    mine: r.uploader_id === auth.user?.id,
  }));
}

/** Upload para storage privado + registro. Sem bucket/migration, erro claro. */
export async function uploadAttachment(appointmentId: string, file: File): Promise<PatientAttachment> {
  const invalid = validateAttachment(file);
  if (invalid) throw new Error(invalid);
  const sb = getSupabase();
  if (!sb) throw new Error("Sessão não encontrada.");
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new Error("Entre novamente para enviar o anexo.");
  const path = attachmentPath(appointmentId, auth.user.id, file.name, crypto.randomUUID());
  const up = await sb.storage.from(ATTACHMENT_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw new Error("Não foi possível enviar. O armazenamento de anexos pode ainda não estar ligado.");
  const { data, error } = await sb.from("consultation_attachments").insert({
    appointment_id: appointmentId, uploader_id: auth.user.id, storage_path: path,
    file_name: sanitizeFileName(file.name), mime_type: file.type, size_bytes: file.size,
  }).select("id,appointment_id,file_name,mime_type,size_bytes,created_at").single();
  if (error) {
    await sb.storage.from(ATTACHMENT_BUCKET).remove([path]).catch(() => {});
    throw new Error("Não foi possível registrar o anexo. Tente de novo.");
  }
  return {
    id: data.id as string, appointmentId, fileName: data.file_name as string,
    mimeType: data.mime_type as string, sizeBytes: data.size_bytes as number,
    createdAt: data.created_at as string, mine: true,
  };
}

/** URL assinada temporária (5 min) — nunca URL pública do anexo. */
export async function attachmentDownloadUrl(attachmentId: string): Promise<string> {
  const sb = getSupabase();
  if (!sb) throw new Error("Sessão não encontrada.");
  const { data: row, error } = await sb.from("consultation_attachments")
    .select("storage_path").eq("id", attachmentId).maybeSingle();
  if (error || !row) throw new Error("Anexo não encontrado ou sem acesso.");
  const { data, error: signError } = await sb.storage.from(ATTACHMENT_BUCKET)
    .createSignedUrl(row.storage_path as string, 300);
  if (signError || !data?.signedUrl) throw new Error("Não foi possível gerar o link do anexo.");
  return data.signedUrl;
}

/** Documentos assinados do paciente (RPC já filtra; filtramos de novo). */
export async function listPatientDocuments(appointmentId?: string): Promise<PrescriptionSummary[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data } = await sb.rpc("list_my_prescriptions");
  const all = patientDocuments(Array.isArray(data) ? (data as PrescriptionSummary[]) : []);
  return appointmentId ? all.filter((d) => d.appointmentId === appointmentId) : all;
}

export interface PatientProfile {
  name: string; email: string; phone: string | null;
  birthDate: string | null; cpf: string | null; allergies: string | null;
}

/** Perfil + dados de saúde informados pelo próprio paciente (RLS: o seu). */
export async function fetchPatientProfile(): Promise<PatientProfile | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;
  const [{ data: user }, { data: patient }] = await Promise.all([
    sb.from("users").select("name,email,phone").eq("id", auth.user.id).maybeSingle(),
    sb.from("patients").select("birth_date,cpf,allergies").eq("user_id", auth.user.id).maybeSingle(),
  ]);
  if (!user) return null;
  return {
    name: user.name as string, email: user.email as string,
    phone: (user.phone as string | null) ?? null,
    birthDate: (patient?.birth_date as string | null) ?? null,
    cpf: (patient?.cpf as string | null) ?? null,
    allergies: (patient?.allergies as string | null) ?? null,
  };
}

/** Atualiza só campos do próprio paciente (telefone e alergias). */
export async function updatePatientHealth(input: { phone: string; allergies: string }): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("Sessão não encontrada.");
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new Error("Entre novamente.");
  const [a, b] = await Promise.all([
    sb.from("users").update({ phone: input.phone.trim() || null }).eq("id", auth.user.id),
    sb.from("patients").update({ allergies: input.allergies.trim() || null }).eq("user_id", auth.user.id),
  ]);
  if (a.error || b.error) throw new Error("Não foi possível salvar. Tente de novo.");
}

export interface PatientPayment {
  id: string; appointmentId: string; amountCents: number; method: string;
  status: string; createdAt: string;
}

/** Pagamentos das próprias consultas (RLS de participante). */
export async function listPatientPayments(): Promise<PatientPayment[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("payments")
    .select("id,appointment_id,amount_cents,method,status,created_at")
    .order("created_at", { ascending: false });
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: r.id as string, appointmentId: r.appointment_id as string,
    amountCents: r.amount_cents as number, method: r.method as string,
    status: r.status as string, createdAt: r.created_at as string,
  }));
}
