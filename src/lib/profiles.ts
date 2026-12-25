// Definição fechada: apenas 3 perfis de usuário no Connect Med.
export const USER_PROFILES = ["patient", "professional", "admin"] as const;
export type UserProfile = (typeof USER_PROFILES)[number];
export const PROFILE_LABEL: Record<UserProfile, string> = {
  patient: "Cliente / Paciente",
  professional: "Médico",
  admin: "Superadministradora",
};
// Médico é exclusivamente CRM (+ RQE opcional por especialidade).
export const DOCTOR_COUNCIL = "CRM";
export const CONSENT_VERSION = "2026-12-25-v1";
// A Superadministradora concentra o backoffice, mas nunca age clinicamente.
export const ADMIN_FORBIDDEN = [
  "agendar ou pagar consulta como paciente",
  "entrar em plantão ou aceitar oferta de teleconsulta",
  "atender, diagnosticar ou registrar evolução clínica",
  "criar, assinar ou revogar prescrição/atestado",
  "editar prontuário ou notas privadas do médico",
  "ler prontuário na rotina (só break-glass auditado, se um dia houver obrigação legal)",
] as const;
export const canActClinically = (role: string | null | undefined) => role === "professional";
export const canUsePatientArea = (role: string | null | undefined) => role === "patient";
export const canUseBackoffice = (role: string | null | undefined) => role === "admin";
