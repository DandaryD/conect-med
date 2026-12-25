import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";

// GET /api/medicamentos/busca?q=... — autocomplete fuzzy (pg_trgm),
// só profissional aprovado (a RPC confere). Sugere dados do catálogo,
// nunca conduta clínica.
export async function GET(request: Request) {
  const sb = await getSupabaseServer();
  if (!sb) return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Entre para buscar." }, { status: 401 });
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? "";
  if (q.trim().length < 2) return NextResponse.json({ items: [] });
  const { data, error } = await sb.rpc("search_medications", {
    p_query: q,
    p_limit: 20,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 422 });
  return NextResponse.json({ items: data ?? [] });
}
