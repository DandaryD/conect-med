import { NextResponse } from "next/server";
import { PROFESSIONALS, SPECIALTIES } from "@/lib/data";
// GET /api/admin/overview — catálogo demo apenas; métricas reais do painel vêm do Supabase com RLS (AdminPanel).
export async function GET() {
  return NextResponse.json({ demo: true, source: "catalogo-demo",
    specialties: SPECIALTIES.length,
    professionals: PROFESSIONALS.length,
    pendingApproval: PROFESSIONALS.filter((p) => !p.approved).length,
    online: PROFESSIONALS.filter((p) => p.online).length,
  });
}
