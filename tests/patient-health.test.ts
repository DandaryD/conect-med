import { describe, expect, it } from "vitest";
import { examStoragePath, healthCompleteness, isHealthProfileComplete, isValidCpf, maskCep, maskCpf, maskPhone, normalizePregnancy, validateExamFile, validatePregnancy } from "@/lib/patient-health";
import { validatePatientRegistration } from "@/lib/registration";
const valid = { name:"Maria Silva", email:"maria@exemplo.com", password:"senha123", confirmPassword:"senha123",
  phone:"(85) 99999-9999", birthDate:"1990-01-15", cpf:"529.982.247-25", allergies:"",
  sex:"mulher" as const, pregnant:true, pregnancyMonths:"nao_sabe",
  emergencyName:"Joao Silva", emergencyPhone:"(85) 98888-8888",
  termsConsent:true, privacyConsent:true, dataProcessingConsent:true };
describe("cadastro paciente LGPD", () => {
  it("CPF válido/inválido e máscaras", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(maskCpf("52998224725")).toBe("529.982.247-25");
    expect(maskPhone("85999999999")).toBe("(85) 99999-9999");
    expect(maskCep("60123456")).toBe("60123-456");
  });
  it("gestação condicional limpa campos", () => {
    expect(normalizePregnancy({sex:"homem",pregnant:true,months:"3"})).toEqual({sex:"homem",pregnant:null,months:""});
    expect(normalizePregnancy({sex:"mulher",pregnant:false,months:"3"}).months).toBe("");
    expect(validatePregnancy({sex:"mulher",pregnant:true,months:""})).toMatch(/meses/);
    expect(validatePregnancy({sex:"mulher",pregnant:true,months:"nao_sabe"})).toBeNull();
  });
  it("bloqueia sem qualquer aceite e senhas divergentes", () => {
    expect(validatePatientRegistration(valid)).toBeNull();
    expect(validatePatientRegistration({...valid,termsConsent:false})).toMatch(/três/);
    expect(validatePatientRegistration({...valid,privacyConsent:false})).toMatch(/três/);
    expect(validatePatientRegistration({...valid,dataProcessingConsent:false})).toMatch(/três/);
    expect(validatePatientRegistration({...valid,confirmPassword:"outra123"})).toMatch(/senhas/);
  });
  it("popup: incompleto não completa, completo libera", () => {
    expect(isHealthProfileComplete(null)).toBe(false);
    expect(healthCompleteness(null)).toBe(0);
  });
  it("exame valida tipo/tamanho e path sanitizado", () => {
    expect(validateExamFile({type:"application/pdf",size:100})).toBeNull();
    expect(validateExamFile({type:"text/html",size:100})).toMatch(/PDF/);
    expect(validateExamFile({type:"image/jpeg",size:11*1024*1024})).toMatch(/10 MB/);
    expect(examStoragePath("11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222","image/jpeg"))
      .toBe("11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg");
  });
});
