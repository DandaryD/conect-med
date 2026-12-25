import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// GET /api/prescricoes/verificar/:code — público, com rate-limit simples.
// Retorna só validade, data, conselho, hash parcial e iniciais (LGPD).
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(request: Request): boolean {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 30;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  if (rateLimited(request)) {
    return NextResponse.json({ error: "Muitas consultas. Aguarde um minuto." }, { status: 429 });
  }
  const { code } = await params;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  }
  const sb = createClient(url, anonKey);
  const { data, error } = await sb.rpc("verify_prescription", { p_code: code });
  if (error || !data) {
    return NextResponse.json({ status: "not_found" }, { status: 404 });
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
