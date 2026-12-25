import type { ProfessionalStatus } from "./types";
import { isValidEmail } from "./utils";

// Regras puras dos cadastros separados. Paciente entra ativo, sem aprovação;
// profissional entra pendente e só atende depois da aprovação administrativa.
export interface PatientRegistration {
  name: string; email: string; password: string; phone: string;
  birthDate: string; cpf: string; allergies: string;
}

export interface ProfessionalRegistration {
  name: string; email: string; password: string; phone: string;
  category: string; specialtyId: string; councilType: string;
  councilNumber: string; councilState: string; modalities: string[]; bio: string;
}

const digits = (value: string) => value.replace(/\D/g, "");

function validateBase(form: { name: string; email: string; password: string; phone: string }) {
  if (form.name.trim().length < 3) return "Informe seu nome completo.";
  if (!isValidEmail(form.email)) return "Informe um e-mail válido.";
  if (form.password.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (digits(form.phone).length < 10) return "Informe um telefone/WhatsApp válido com DDD.";
  return null;
}

export function validatePatientRegistration(form: PatientRegistration): string | null {
  const base = validateBase(form);
  if (base) return base;
  if (!form.birthDate) return "Informe sua data de nascimento.";
  const birth = new Date(`${form.birthDate}T12:00:00`);
  if (Number.isNaN(birth.getTime()) || birth > new Date()) return "Informe uma data de nascimento válida.";
  if (form.cpf && digits(form.cpf).length !== 11) return "O CPF precisa ter 11 números.";
  return null;
}

export function validateProfessionalRegistration(form: ProfessionalRegistration): string | null {
  const base = validateBase(form);
  if (base) return base;
  if (!form.category.trim()) return "Informe sua categoria profissional.";
  if (!form.specialtyId) return "Escolha sua especialidade.";
  if (!form.councilType.trim() || digits(form.councilNumber).length < 3 || form.councilState.trim().length !== 2) {
    return "Informe o conselho, o número de registro e a UF.";
  }
  if (form.modalities.length === 0) return "Escolha pelo menos uma modalidade de atendimento.";
  if (form.bio.trim().length < 20) return "Escreva um resumo profissional com pelo menos 20 caracteres.";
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
