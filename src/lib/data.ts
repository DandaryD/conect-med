import type { Professional, Specialty } from "./types";

// Catálogo inicial (seed demo). Em produção, vem das tabelas specialties/professionals do Supabase.
export const SPECIALTIES: Specialty[] = [
  { id: "clinica-geral", name: "Clínica Geral", icon: "🩺", description: "Avaliação completa, sintomas gerais e encaminhamentos.", priceCents: 8900, color: "#ede9fe" },
  { id: "pediatria", name: "Pediatria", icon: "🧒", description: "Saúde de bebês, crianças e adolescentes.", priceCents: 9900, color: "#fce7f3" },
  { id: "psicologia", name: "Psicologia", icon: "🧠", description: "Terapia online com escuta acolhedora e sigilosa.", priceCents: 11900, color: "#e0e7ff" },
  { id: "psiquiatria", name: "Psiquiatria", icon: "💬", description: "Saúde mental, ansiedade, depressão e sono.", priceCents: 17900, color: "#ddd6fe" },
  { id: "dermatologia", name: "Dermatologia", icon: "✨", description: "Pele, cabelo e unhas com análise por foto e vídeo.", priceCents: 13900, color: "#fef3c7" },
  { id: "ginecologia", name: "Ginecologia", icon: "🌸", description: "Saúde da mulher em todas as fases.", priceCents: 14900, color: "#ffe4e6" },
  { id: "cardiologia", name: "Cardiologia", icon: "❤️", description: "Pressão, palpitações e prevenção cardiovascular.", priceCents: 16900, color: "#fee2e2" },
  { id: "nutricao", name: "Nutrição", icon: "🥗", description: "Plano alimentar personalizado e acompanhamento.", priceCents: 9900, color: "#dcfce7" },
  { id: "ortopedia", name: "Ortopedia", icon: "🦴", description: "Dores articulares, coluna e lesões esportivas.", priceCents: 14900, color: "#e0f2fe" },
  { id: "endocrinologia", name: "Endocrinologia", icon: "⚖️", description: "Diabetes, tireoide e metabolismo.", priceCents: 15900, color: "#fef9c3" },
  { id: "oftalmologia", name: "Oftalmologia", icon: "👁️", description: "Visão, irritações e triagem ocular.", priceCents: 13900, color: "#cffafe" },
  { id: "fisioterapia", name: "Fisioterapia", icon: "🏃", description: "Reabilitação guiada e exercícios em casa.", priceCents: 8900, color: "#d1fae5" },
];

const slots = ["09:00", "10:30", "14:00", "15:30", "17:00", "19:30"];
export const PROFESSIONALS: Professional[] = [
  { id: "prof-ana", name: "Dra. Ana Ribeiro", specialtyId: "clinica-geral", council: "CRM-SP 182.441", bio: "Clínica geral com foco em medicina preventiva e doenças crônicas.", rating: 4.9, reviews: 412, priceCents: 8900, approved: true, online: true, nextSlots: slots },
  { id: "prof-bruno", name: "Dr. Bruno Almeida", specialtyId: "pediatria", council: "CRM-RJ 98.210", bio: "Pediatra há 12 anos, atendimento humanizado para famílias.", rating: 5.0, reviews: 638, priceCents: 9900, approved: true, online: true, nextSlots: slots },
  { id: "prof-carla", name: "Carla Menezes", specialtyId: "psicologia", council: "CRP 06/154.882", bio: "Psicóloga clínica, TCC para ansiedade e estresse.", rating: 4.9, reviews: 521, priceCents: 11900, approved: true, online: false, nextSlots: slots },
  { id: "prof-diego", name: "Dr. Diego Santos", specialtyId: "psiquiatria", council: "CRM-MG 71.905", bio: "Psiquiatra com atuação em transtornos de humor e sono.", rating: 4.8, reviews: 287, priceCents: 17900, approved: true, online: true, nextSlots: slots },
  { id: "prof-elisa", name: "Dra. Elisa Prado", specialtyId: "dermatologia", council: "CRM-PR 33.118", bio: "Dermatologia clínica e estética, acne e manchas.", rating: 4.9, reviews: 394, priceCents: 13900, approved: true, online: false, nextSlots: slots },
  { id: "prof-felipe", name: "Dr. Felipe Costa", specialtyId: "cardiologia", council: "CRM-BA 24.670", bio: "Cardiologista preventivo, hipertensão e check-up.", rating: 4.8, reviews: 231, priceCents: 16900, approved: true, online: true, nextSlots: slots },
  { id: "prof-gabi", name: "Gabriela Nunes", specialtyId: "nutricao", council: "CRN-3 55.901", bio: "Nutrição comportamental e emagrecimento sustentável.", rating: 5.0, reviews: 702, priceCents: 9900, approved: true, online: true, nextSlots: slots },
  { id: "prof-henrique", name: "Dr. Henrique Luz", specialtyId: "ginecologia", council: "CRM-CE 15.344", bio: "Ginecologia e obstetrícia, pré-natal de baixo risco.", rating: 4.9, reviews: 318, priceCents: 14900, approved: false, online: false, nextSlots: slots },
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
