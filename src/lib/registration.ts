import type { ProfessionalStatus } from "./types";
import { isValidEmail } from "./utils";
import { isValidCpf, onlyDigits, validatePregnancy, type BiologicalSex } from "./patient-health";

// Regras puras dos cadastros separados. Paciente entra ativo, sem aprovação;
// profissional entra pendente e só atende depois da aprovação administrativa.
export interface PatientRegistration {
  name: string; email: string; password: string; phone: string;
  birthDate: string; cpf: string; allergies: string;
  confirmPassword?: string; sex?: BiologicalSex; pregnant?: boolean | null;
  pregnancyMonths?: string; emergencyName?: string; emergencyPhone?: string;
  termsConsent?: boolean; privacyConsent?: boolean; dataProcessingConsent?: boolean;
  lgpdConsent?: boolean; telemedicineConsent?: boolean;
}

export interface ProfessionalRegistration {
  name: string; email: string; password: string; phone: string;
  category: string; specialtyIds: string[]; councilType: string;
  councilNumber: string; councilState: string; rqeNumber?: string; modalities?: string[];
  lgpdConsent?: boolean; termsConsent?: boolean;
}

const digits = (value: string) => value.replace(/\D/g, "");

function validateBase(form: { name: string; email: string; password: string; phone: string }) {
  if (form.name.trim().split(/\s+/).filter(Boolean).length < 2) return "Informe nome e sobrenome.";
  if (!isValidEmail(form.email)) return "Informe um e-mail válido.";
  if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) return "A senha precisa ter pelo menos 8 caracteres, com letras e números.";
  if (digits(form.phone).length < 10) return "Informe um telefone/WhatsApp válido com DDD.";
  return null;
}

export function validatePatientRegistration(form: PatientRegistration): string | null {
  const base = validateBase(form);
  if (base) return base;
  if (!form.birthDate) return "Informe sua data de nascimento.";
  const birth = new Date(`${form.birthDate}T12:00:00`);
  if (Number.isNaN(birth.getTime()) || birth > new Date()) return "Informe uma data de nascimento válida.";
  if (!isValidCpf(form.cpf)) return "Informe um CPF válido.";
  if (form.confirmPassword !== undefined && form.confirmPassword !== form.password) return "As senhas não conferem.";
  const preg = validatePregnancy({ sex: form.sex ?? "", pregnant: form.pregnant ?? null, months: form.pregnancyMonths ?? "" });
  if (preg) return preg;
  if ((form.emergencyName ?? "").trim().split(/\s+/).filter(Boolean).length < 2) return "Informe o nome completo do contato de emergência.";
  if (onlyDigits(form.emergencyPhone ?? "").length < 10) return "Informe o celular do contato de emergência com DDD.";
  if (!form.termsConsent || !form.privacyConsent || !form.dataProcessingConsent)
    return "Aceite os três itens obrigatórios para criar a conta.";
  return null;
}

export function validateProfessionalRegistration(form: ProfessionalRegistration): string | null {
  const base = validateBase(form);
  if (base) return base;
  if (form.category && !/médic/i.test(form.category)) return "O perfil médico do Connect Med é exclusivo para médicos (CRM/RQE).";
  if (!form.specialtyIds?.length) return "Escolha pelo menos uma especialidade em que você atua.";
  if (form.councilType.trim().toUpperCase() !== "CRM" || digits(form.councilNumber).length < 3 || form.councilState.trim().length !== 2) {
    return "Informe o CRM, o número de registro e a UF. Outros conselhos não são aceitos neste perfil.";
  }
  if (form.rqeNumber && digits(form.rqeNumber).length < 3) return "Confira o número do RQE informado.";
  if (form.lgpdConsent === false || form.termsConsent === false) return "Aceite os termos e o consentimento LGPD para continuar.";
  return null;
}

export function councilLabel(form: Pick<ProfessionalRegistration, "councilType" | "councilNumber" | "councilState">) {
  return `${form.councilType.trim().toUpperCase()}-${form.councilState.trim().toUpperCase()} ${form.councilNumber.trim()}`;
}

export interface ProfessionalStatusInfo {
  label: string;
  description: string;
  approved: boolean;
}

export function professionalStatusInfo(
  status: ProfessionalStatus | string | null | undefined,
  approved = false,
): ProfessionalStatusInfo {
  if (approved || status === "approved") {
    return {
      label: "Perfil aprovado",
      description: "Seu perfil está liberado para atender pacientes no Connect Med.",
      approved: true,
    };
  }
  switch (status) {
    case "in_review":
      return { label: "Em análise", description: "A administração está conferindo seu cadastro e registro profissional.", approved: false };
    case "correction_requested":
      return { label: "Correção solicitada", description: "Confira a observação da administração e corrija os dados solicitados.", approved: false };
    case "rejected":
      return { label: "Cadastro não aprovado", description: "Seu cadastro não foi aprovado. Confira a observação da administração.", approved: false };
    case "suspended":
      return { label: "Perfil suspenso", description: "Seu perfil está suspenso e não recebe atendimentos no momento.", approved: false };
    case "inactive":
      return { label: "Perfil inativo", description: "Seu perfil está inativo e não recebe atendimentos no momento.", approved: false };
    default:
      return { label: "Aguardando aprovação", description: "Seu cadastro foi recebido e aguarda a aprovação da administração.", approved: false };
  }
}

// Traduz o erro do Supabase Auth. A causa real do bloqueio de 2026-12-25 foi
// over_email_send_rate_limit: confirmação de e-mail ligada com o e-mail
// embutido do Supabase (limite baixíssimo no plano gratuito). A correção é
// desligar "Confirm email" no painel ou ligar SMTP próprio; aqui a tela pelo
// menos diz o que aconteceu em vez da mensagem genérica.
export function signUpErrorMessage(error: { code?: string; message?: string; status?: number } | null): string {
  const code = error?.code ?? "";
  if (code === "over_email_send_rate_limit" || error?.status === 429) {
    return "Limite de e-mails de confirmação atingido. Aguarde alguns minutos e tente cadastrar novamente.";
  }
  if (code === "user_already_exists" || code === "email_exists") {
    return "Este e-mail já tem conta no Connect Med. Toque em Entrar ou use outro e-mail.";
  }
  if (code === "weak_password") {
    return "Senha fraca. Use pelo menos 8 caracteres, com letras e números.";
  }
  if (code === "validation_failed" || code === "email_address_invalid") {
    return "Confira os dados: e-mail ou senha em formato inválido.";
  }
  if (code === "signup_disabled") {
    return "Cadastro temporariamente indisponível. Tente novamente mais tarde.";
  }
  if (code === "unexpected_failure" || /database error/i.test(error?.message ?? "")) {
    return "O servidor recusou a criação da conta. Confira se o e-mail ou o CPF já estão cadastrados; se não estiverem, tente novamente em alguns minutos.";
  }
  return "Não foi possível criar a conta. Confira os dados ou tente entrar.";
}
