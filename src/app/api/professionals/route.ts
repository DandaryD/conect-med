import { NextResponse } from "next/server";
import { PROFESSIONALS } from "@/lib/data";
// GET /api/professionals?especialidade=clinica-geral — profissionais aprovados.
export async function GET(req: Request) {
  const spec = new URL(req.url).searchParams.get("especialidade");
  const professionals = PROFESSIONALS.filter((p) => p.approved && (!spec || p.specialtyId === spec));
  return NextResponse.json({ professionals });
}
