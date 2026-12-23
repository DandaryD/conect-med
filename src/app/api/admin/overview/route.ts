import { NextResponse } from "next/server";
import { PROFESSIONALS, SPECIALTIES } from "@/lib/data";
// GET /api/admin/overview — resumo para o painel (demo; proteger com auth em produção).
export async function GET() {
  return NextResponse.json({
    specialties: SPECIALTIES.length,
    professionals: PROFESSIONALS.length,
    pendingApproval: PROFESSIONALS.filter((p) => !p.approved).length,
    online: PROFESSIONALS.filter((p) => p.online).length,
  });
}
