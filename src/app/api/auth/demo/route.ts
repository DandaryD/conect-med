import { NextResponse } from "next/server";
import { supabaseConfigured } from "@/lib/supabase";
import { isValidEmail, uid } from "@/lib/utils";
// POST /api/auth/demo { email, role } — sessão demo. Em produção: Supabase Auth.
export async function POST(req: Request) {
  if (supabaseConfigured) {
    return NextResponse.json({ error: "Recurso indisponível em produção." }, { status: 404 });
  }
  const { email, role = "patient", name } = await req.json().catch(() => ({}));
  if (!isValidEmail(email ?? "")) return NextResponse.json({ error: "E-mail inválido" }, { status: 400 });
  if (!["patient", "professional", "admin"].includes(role)) return NextResponse.json({ error: "Papel inválido" }, { status: 400 });
  return NextResponse.json({ user: { id: uid("usr"), name: name ?? email.split("@")[0], email, role }, mode: "demo" });
}
