import { NextResponse } from "next/server";
import { supabaseConfigured } from "@/lib/supabase";
import { uid } from "@/lib/utils";
// Consultas em memória (modo demo do servidor). Com Supabase, gravar na tabela appointments.
type Apt = Record<string, unknown>;
const store: Apt[] = (globalThis as { __conectApts?: Apt[] }).__conectApts ??= [];
export async function GET() {
  if (supabaseConfigured) return NextResponse.json({ error: "Recurso indisponível em produção." }, { status: 404 });
  return NextResponse.json({ appointments: store });
}
export async function POST(req: Request) {
  if (supabaseConfigured) return NextResponse.json({ error: "Recurso indisponível em produção." }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body?.professionalId || !body?.date || !body?.time) {
    return NextResponse.json({ error: "professionalId, date e time são obrigatórios" }, { status: 400 });
  }
  const appointment = { id: uid("apt"), status: "scheduled", createdAt: new Date().toISOString(), ...body };
  store.unshift(appointment);
  return NextResponse.json({ appointment }, { status: 201 });
}
