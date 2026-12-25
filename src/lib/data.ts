import type { Professional, Specialty } from "./types";

// Catálogo real de especialidades (mesmos ids da tabela specialties do Supabase).
// Profissionais vêm sempre do banco — nenhum profissional fictício no código.
export const SPECIALTIES: Specialty[] = [
  { id: "clinica-geral", name: "Clínica Geral", icon: "stethoscope", description: "Avaliação completa, sintomas gerais e encaminhamentos.", priceCents: 8900, color: "#fff2f5" },
  { id: "pediatria", name: "Pediatria", icon: "child", description: "Saúde de bebês, crianças e adolescentes.", priceCents: 9900, color: "#fce7f3" },
  { id: "psicologia", name: "Psicologia", icon: "brain", description: "Terapia online com escuta acolhedora e sigilosa.", priceCents: 11900, color: "#e0e7ff" },
  { id: "psiquiatria", name: "Psiquiatria", icon: "chat", description: "Saúde mental, ansiedade, depressão e sono.", priceCents: 17900, color: "#ddd6fe" },
  { id: "dermatologia", name: "Dermatologia", icon: "sparkles", description: "Pele, cabelo e unhas com análise por foto e vídeo.", priceCents: 13900, color: "#fef3c7" },
  { id: "ginecologia", name: "Ginecologia", icon: "flower", description: "Saúde da mulher em todas as fases.", priceCents: 14900, color: "#ffe4e6" },
  { id: "cardiologia", name: "Cardiologia", icon: "heart", description: "Pressão, palpitações e prevenção cardiovascular.", priceCents: 16900, color: "#fee2e2" },
  { id: "nutricao", name: "Nutrição", icon: "leaf", description: "Plano alimentar personalizado e acompanhamento.", priceCents: 9900, color: "#dcfce7" },
  { id: "ortopedia", name: "Ortopedia", icon: "bone", description: "Dores articulares, coluna e lesões esportivas.", priceCents: 14900, color: "#e0f2fe" },
  { id: "endocrinologia", name: "Endocrinologia", icon: "scale", description: "Diabetes, tireoide e metabolismo.", priceCents: 15900, color: "#fef9c3" },
  { id: "oftalmologia", name: "Oftalmologia", icon: "eye", description: "Visão, irritações e triagem ocular.", priceCents: 13900, color: "#cffafe" },
  { id: "fisioterapia", name: "Fisioterapia", icon: "activity", description: "Reabilitação guiada e exercícios em casa.", priceCents: 8900, color: "#d1fae5" },
];


export const specialtyById = (id: string) => SPECIALTIES.find((s) => s.id === id);
// Profissional pode atuar em várias especialidades; specialtyId é a principal
// (compatibilidade) e specialtyIds lista todas as escolhidas no cadastro.
export const professionalSpecialtyIds = (p: Pick<Professional, "specialtyId" | "specialtyIds">): string[] =>
  [...new Set([...(p.specialtyIds ?? []), p.specialtyId].filter(Boolean))];
export const professionalHasSpecialty = (p: Pick<Professional, "specialtyId" | "specialtyIds">, specialtyId: string) =>
  professionalSpecialtyIds(p).includes(specialtyId);
export const professionalSpecialtyNames = (p: Pick<Professional, "specialtyId" | "specialtyIds">) =>
  professionalSpecialtyIds(p).map((id) => specialtyById(id)?.name ?? id).join(", ");
export const professionalById = (list: Professional[], id: string) => list.find((p) => p.id === id);
