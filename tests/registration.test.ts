import { describe, expect, it } from "vitest";
import {
  councilLabel,
  professionalStatusInfo,
  signUpErrorMessage,
  validatePatientRegistration,
  validateProfessionalRegistration,
} from "@/lib/registration";

const patient = {
  name: "Paciente Teste", email: "paciente@exemplo.com", password: "senha123", confirmPassword: "senha123",
  phone: "(85) 99999-9999", birthDate: "1990-01-15", cpf: "529.982.247-25", allergies: "",
  sex: "homem" as const, pregnant: null, pregnancyMonths: "",
  emergencyName: "Contato Teste", emergencyPhone: "(85) 98888-8888",
  termsConsent: true, privacyConsent: true, dataProcessingConsent: true,
};
const professional = {
  name: "Profissional Teste", email: "profissional@exemplo.com", password: "senha123",
  phone: "(85) 99999-9999", category: "Médico(a)", specialtyIds: ["clinica-geral", "cardiologia"],
  councilType: "CRM", councilNumber: "123.456", councilState: "CE",
  modalities: ["video", "chat"],
};

describe("cadastros separados", () => {
  it("paciente válido não depende de aprovação", () => {
    expect(validatePatientRegistration(patient)).toBeNull();
    expect(validatePatientRegistration({ ...patient, birthDate: "" })).toMatch(/nascimento/);
    expect(validatePatientRegistration({ ...patient, cpf: "123" })).toMatch(/CPF/);
  });

  it("profissional exige categoria, especialidades e registro (sem resumo)", () => {
    expect(validateProfessionalRegistration(professional)).toBeNull();
    expect(validateProfessionalRegistration({ ...professional, councilNumber: "" })).toMatch(/registro/);
    expect(validateProfessionalRegistration({ ...professional, specialtyIds: [] })).toMatch(/especialidade/);
    expect(validateProfessionalRegistration({ ...professional, specialtyIds: ["pediatria", "clinica-geral", "dermatologia"] })).toBeNull();
    expect(validateProfessionalRegistration({ ...professional, modalities: [] })).toBeNull(); // modalidades fixas: vídeo + chat
    expect(councilLabel(professional)).toBe("CRM-CE 123.456");
    expect(validateProfessionalRegistration({ ...professional, councilType: "CRO" })).toMatch(/CRM/);
    expect(validateProfessionalRegistration({ ...professional, category: "Psicólogo(a)" })).toMatch(/médicos/);
    expect(validateProfessionalRegistration({ ...professional, rqeNumber: "12345" })).toBeNull();
    expect(validatePatientRegistration({ ...patient, privacyConsent: false })).toMatch(/três/);
  });

  it("status do profissional só libera atendimento quando aprovado", () => {
    expect(professionalStatusInfo("pending", false)).toMatchObject({ label: "Aguardando aprovação", approved: false });
    expect(professionalStatusInfo("in_review", false).approved).toBe(false);
    expect(professionalStatusInfo("correction_requested", false).label).toBe("Correção solicitada");
    expect(professionalStatusInfo("approved", true)).toMatchObject({ label: "Perfil aprovado", approved: true });
  });
});

describe("erros de cadastro", () => {
  it("limite de e-mail de confirmação vira mensagem clara", () => {
    expect(signUpErrorMessage({ code: "over_email_send_rate_limit", status: 429 })).toMatch(/Limite de e-mails/);
  });
  it("e-mail já cadastrado orienta a entrar", () => {
    expect(signUpErrorMessage({ code: "user_already_exists" })).toMatch(/já tem conta/);
  });
  it("erro de banco no cadastro orienta conferir e-mail/CPF duplicado", () => {
    expect(signUpErrorMessage({ code: "unexpected_failure", message: "Database error saving new user" })).toMatch(/e-mail ou o CPF já estão cadastrados/);
  });
  it("erro desconhecido mantém a mensagem genérica", () => {
    expect(signUpErrorMessage({ code: "outro" })).toMatch(/Não foi possível/);
    expect(signUpErrorMessage(null)).toMatch(/Não foi possível/);
  });
});
