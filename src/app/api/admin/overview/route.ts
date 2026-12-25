import { NextResponse } from "next/server";
import { PROFESSIONALS, SPECIALTIES } from "@/lib/data";
import { supabaseConfigured } from "@/lib/supabase";
// GET /api/admin/overview — em produção NÃO devolve catálogo demo: as métricas
// reais vivem no painel autenticado (Supabase + RLS). Demo só sem Supabase.
export async function GET() {
  if (supabaseConfigured) {
    return NextResponse.json({ demo: false, source: "supabase",
      note: "Métricas reais no painel administrativo autenticado.",
      specialties: SPECIALTIES.length, professionals: null, pendingApproval: null, online: null });
  }
  return NextResponse.json({ demo: true, source: "catalogo-demo",
    specialties: SPECIALTIES.length,
    professionals: PROFESSIONALS.length,
    pendingApproval: PROFESSIONALS.filter((p) => !p.approved).length,
    online: PROFESSIONALS.filter((p) => p.online).length,
  });
}
