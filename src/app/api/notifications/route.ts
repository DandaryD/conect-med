import { NextResponse } from "next/server";
// Notificações desativadas por enquanto: nenhum dado é lido ou gerado.
export async function GET() {
  return NextResponse.json({ error: "Notificações desativadas." }, { status: 404 });
}
