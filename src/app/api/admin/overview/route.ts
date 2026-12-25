import { NextResponse } from "next/server";
import { SPECIALTIES } from "@/lib/data";
// GET /api/admin/overview — métricas reais vivem no painel autenticado
// (Supabase + RLS); aqui só o tamanho do catálogo real de especialidades.
export async function GET() {
  return NextResponse.json({ source: "supabase",
    note: "Métricas reais no painel administrativo autenticado.",
    specialties: SPECIALTIES.length, professionals: null, pendingApproval: null, online: null });
}
