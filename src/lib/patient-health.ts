"use client";
import { getSupabase } from "./supabase";

// Cadastro inicial do paciente, perfil de saúde e exames (LGPD).
// Funções puras testáveis + acesso Supabase com RLS (só o próprio paciente;
// médico só com consulta vinculada; Superadministradora sem leitura rotineira).
export const CONSENT_VERSION = "2026-12-25-v2";
export const EXAM_BUCKET = "patient-exams";
export const EXAM_MAX_BYTES = 10 * 1024 * 1024;
export const EXAM_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf",
};
export const onlyDigits = (v: string) => v.replace(/\D/g, "");

export function isValidCpf(value: string): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}
export function maskCpf(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}
export function maskPhone(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
export function maskCep(v: string) {
  const d = onlyDigits(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}
export type BiologicalSex = "homem" | "mulher" | "";
export interface Pregnancy { sex: BiologicalSex; pregnant: boolean | null; months: string }
export function normalizePregnancy(p: Pregnancy): Pregnancy {
  if (p.sex !== "mulher") return { sex: p.sex, pregnant: null, months: "" };
  if (p.pregnant !== true) return { sex: p.sex, pregnant: p.pregnant, months: "" };
  return p;
}
export function validatePregnancy(p: Pregnancy): string | null {
  if (!p.sex) return "Informe o sexo biológico.";
  if (p.sex === "mulher" && p.pregnant === null) return "Informe se é gestante.";
  if (p.sex === "mulher" && p.pregnant && !/^(1|2|3|4|5|6|7|8|9|nao_sabe)$/.test(p.months))
    return "Informe quantos meses de gestação ou Não sabe.";
  return null;
}
export function validateExamFile(file: { type: string; size: number }): string | null {
  if (!EXAM_TYPES[file.type]) return "Envie apenas PDF, JPG, PNG ou WebP.";
  if (file.size <= 0) return "Arquivo vazio.";
  if (file.size > EXAM_MAX_BYTES) return "Arquivo maior que 10 MB.";
  return null;
}
export function examStoragePath(patientId: string, uuid: string, mime: string): string {
  const ext = EXAM_TYPES[mime];
  if (!ext || !/^[0-9a-f-]{36}$/i.test(patientId) || !/^[0-9a-f-]{36}$/i.test(uuid))
    throw new Error("Caminho de exame inválido.");
  return `${patientId}/${uuid}.${ext}`;
}

export interface HealthProfile {
  patientId: string; name: string; email: string; phone: string | null;
  birthDate: string | null; cpf: string | null; sex: string | null;
  pregnant: boolean | null; pregnancyMonths: string | null;
  emergencyName: string | null; emergencyPhone: string | null;
  cep: string; state: string; city: string; neighborhood: string;
  street: string; number: string; complement: string;
  preexisting: string; preexistingDetail: string; allergiesFlag: string; allergiesDetail: string;
  continuousMeds: string; continuousMedsDetail: string; surgeries: string; surgeriesDetail: string;
  chronic: string; chronicDetail: string; familyHistory: string; familyHistoryDetail: string;
  weightKg: string; heightCm: string; bpSystolic: string; bpDiastolic: string; bpMeasuredAt: string;
  treatmentHistory: string; recentSurgery: string; recentSurgeryDetail: string; recentSurgeryWhen: string;
  smoker: string; smokerDetail: string; illicitSubstance: string; illicitDetail: string;
  alcohol: string; additionalInfo: string; symptoms: string; symptomsDuration: string;
  pain: string; painLocation: string; painScale: string;
  physicalActivity: string; activityDetail: string; activityFrequency: string;
}
const HEALTH_FIELDS = [
  "cep","state","city","neighborhood","street","number","complement",
  "preexisting","preexistingDetail","allergiesFlag","allergiesDetail","continuousMeds","continuousMedsDetail",
  "surgeries","surgeriesDetail","chronic","chronicDetail","familyHistory","familyHistoryDetail",
  "weightKg","heightCm","bpSystolic","bpDiastolic","bpMeasuredAt","treatmentHistory",
  "recentSurgery","recentSurgeryDetail","recentSurgeryWhen","smoker","smokerDetail",
  "illicitSubstance","illicitDetail","alcohol","additionalInfo","symptoms","symptomsDuration",
  "pain","painLocation","painScale","physicalActivity","activityDetail","activityFrequency",
] as const;
export function healthCompleteness(p: Partial<HealthProfile> | null): number {
  if (!p) return 0;
  const core = [p.cpf, p.birthDate, p.sex, p.emergencyName, p.emergencyPhone];
  const all = [...core, ...HEALTH_FIELDS.map((f) => p[f])];
  const filled = all.filter((v) => v !== null && v !== undefined && String(v).trim() !== "").length;
  return Math.round((filled / all.length) * 100);
}
export function isHealthProfileComplete(p: Partial<HealthProfile> | null): boolean {
  return !!p && healthCompleteness(p) >= 80 && !!p.cpf && !!p.sex && !!p.cep && !!p.city;
}

const COL: Record<string, string> = {
  cep:"cep", state:"state", city:"city", neighborhood:"neighborhood", street:"street", number:"number", complement:"complement",
  preexisting:"preexisting_disease", preexistingDetail:"preexisting_detail", allergiesFlag:"allergies_flag", allergiesDetail:"allergies_detail",
  continuousMeds:"continuous_meds", continuousMedsDetail:"continuous_meds_detail", surgeries:"surgeries", surgeriesDetail:"surgeries_detail",
  chronic:"chronic_condition", chronicDetail:"chronic_detail", familyHistory:"family_history", familyHistoryDetail:"family_history_detail",
  weightKg:"weight_kg", heightCm:"height_cm", bpSystolic:"bp_systolic", bpDiastolic:"bp_diastolic", bpMeasuredAt:"bp_measured_at",
  treatmentHistory:"treatment_history", recentSurgery:"recent_surgery", recentSurgeryDetail:"recent_surgery_detail",
  recentSurgeryWhen:"recent_surgery_when", smoker:"smoker", smokerDetail:"smoker_detail", illicitSubstance:"illicit_substance",
  illicitDetail:"illicit_detail", alcohol:"alcohol", additionalInfo:"additional_info", symptoms:"symptoms",
  symptomsDuration:"symptoms_duration", pain:"pain", painLocation:"pain_location", painScale:"pain_scale",
  physicalActivity:"physical_activity", activityDetail:"activity_detail", activityFrequency:"activity_frequency",
};

export async function fetchHealthProfile(): Promise<HealthProfile | null> {
  const sb = getSupabase(); if (!sb) return null;
  const { data: auth } = await sb.auth.getUser(); if (!auth.user) return null;
  const [{ data: user }, { data: patient }] = await Promise.all([
    sb.from("users").select("name,email,phone").eq("id", auth.user.id).maybeSingle(),
    sb.from("patients").select("id,birth_date,cpf,allergies,biological_sex,is_pregnant,pregnancy_months,emergency_contact_name,emergency_contact_phone")
      .eq("user_id", auth.user.id).maybeSingle(),
  ]);
  if (!user || !patient) return null;
  const { data: h } = await sb.from("patient_health_profiles").select("*").eq("patient_id", patient.id).maybeSingle();
  const base: Record<string, string> = {};
  for (const f of HEALTH_FIELDS) base[f] = h?.[COL[f]] == null ? "" : String(h[COL[f]]);
  if (!base.allergiesDetail && patient.allergies) base.allergiesDetail = String(patient.allergies);
  return {
    ...base, patientId: patient.id, name: user.name, email: user.email, phone: user.phone ?? null,
    birthDate: patient.birth_date ?? null, cpf: patient.cpf ?? null, sex: patient.biological_sex ?? null,
    pregnant: patient.is_pregnant ?? null, pregnancyMonths: patient.pregnancy_months ?? null,
    emergencyName: patient.emergency_contact_name ?? null, emergencyPhone: patient.emergency_contact_phone ?? null,
  } as HealthProfile;
}

export async function saveHealthProfile(p: HealthProfile): Promise<void> {
  const sb = getSupabase(); if (!sb) throw new Error("Sessão não encontrada.");
  const { data: auth } = await sb.auth.getUser(); if (!auth.user) throw new Error("Entre novamente.");
  const num = (v: string) => v.trim() ? Number(v.replace(",", ".")) : null;
  const row: Record<string, unknown> = { patient_id: p.patientId, updated_at: new Date().toISOString() };
  for (const f of HEALTH_FIELDS) {
    const v = String(p[f] ?? "").trim();
    row[COL[f]] = ["weightKg","heightCm","bpSystolic","bpDiastolic","painScale"].includes(f) ? num(v) : (v || null);
  }
  const preg = normalizePregnancy({ sex: (p.sex ?? "") as BiologicalSex, pregnant: p.pregnant, months: p.pregnancyMonths ?? "" });
  const results = await Promise.all([
    sb.from("users").update({ phone: p.phone }).eq("id", auth.user.id),
    sb.from("patients").update({
      biological_sex: preg.sex || null, is_pregnant: preg.pregnant,
      pregnancy_months: preg.months || null,
      emergency_contact_name: p.emergencyName, emergency_contact_phone: p.emergencyPhone,
      allergies: p.allergiesDetail || null,
    }).eq("user_id", auth.user.id),
    sb.from("patient_health_profiles").upsert(row, { onConflict: "patient_id" }),
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error("Não foi possível salvar. Confira os dados e tente de novo.");
}

export interface ExamFile { id: string; title: string | null; examDate: string | null; fileName: string; sizeBytes: number; createdAt: string; storagePath: string }
export async function listExamFiles(patientId: string): Promise<ExamFile[]> {
  const sb = getSupabase(); if (!sb) return [];
  const { data, error } = await sb.from("patient_exam_files")
    .select("id,title,exam_date,original_filename,size_bytes,created_at,storage_path")
    .eq("patient_id", patientId).order("created_at", { ascending: false });
  if (error) throw new Error("Exames ainda não estão disponíveis neste servidor.");
  return (data ?? []).map((r) => ({ id: r.id, title: r.title, examDate: r.exam_date, fileName: r.original_filename, sizeBytes: r.size_bytes, createdAt: r.created_at, storagePath: r.storage_path }));
}
export async function uploadExamFile(patientId: string, file: File, title: string, examDate: string): Promise<void> {
  const invalid = validateExamFile(file); if (invalid) throw new Error(invalid);
  const sb = getSupabase(); if (!sb) throw new Error("Sessão não encontrada.");
  const path = examStoragePath(patientId, crypto.randomUUID(), file.type);
  const up = await sb.storage.from(EXAM_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw new Error("Não foi possível enviar o exame.");
  const { error } = await sb.from("patient_exam_files").insert({
    patient_id: patientId, storage_path: path, original_filename: file.name.slice(0, 160),
    mime_type: file.type, size_bytes: file.size, title: title.trim() || null, exam_date: examDate || null,
  });
  if (error) { await sb.storage.from(EXAM_BUCKET).remove([path]).catch(() => {}); throw new Error("Não foi possível registrar o exame."); }
}
export async function examSignedUrl(path: string): Promise<string> {
  const sb = getSupabase(); if (!sb) throw new Error("Sessão não encontrada.");
  const { data, error } = await sb.storage.from(EXAM_BUCKET).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error("Não foi possível abrir o exame.");
  return data.signedUrl;
}
export async function deleteExamFile(exam: ExamFile): Promise<void> {
  const sb = getSupabase(); if (!sb) throw new Error("Sessão não encontrada.");
  const { error } = await sb.from("patient_exam_files").delete().eq("id", exam.id);
  if (error) throw new Error("Não foi possível excluir o exame.");
  await sb.storage.from(EXAM_BUCKET).remove([exam.storagePath]).catch(() => {});
}
