import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { PROFESSIONALS } from "@/lib/data";
import { supabaseConfigured } from "@/lib/supabase";
// GET /api/professionals?especialidade=clinica-geral — profissionais aprovados.
// Produção: linhas reais do Supabase (RLS de leitura pública de aprovados);
// se a leitura falhar, lista vazia — nunca o catálogo demo.
export async function GET(req: Request) {
  const spec = new URL(req.url).searchParams.get("especialidade");
  if (!supabaseConfigured) {
    const professionals = PROFESSIONALS.filter((p) => p.approved && (!spec || p.specialtyId === spec));
    return NextResponse.json({ professionals, demo: true });
  }
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  let query = sb.from("professionals")
    .select("id,specialty_id,council,bio,rating,reviews,price_cents,online,users(name)")
    .eq("approved", true);
  if (spec) query = query.eq("specialty_id", spec);
  const { data, error } = await query;
  if (error) return NextResponse.json({ professionals: [], demo: false, error: "Profissionais indisponíveis no momento." });
  type Row = { id: string; specialty_id: string; council: string; bio: string | null;
    rating: number | null; reviews: number | null; price_cents: number | null;
    online: boolean | null; users: { name: string } | { name: string }[] | null };
  const professionals = ((data ?? []) as unknown as Row[]).map((p) => ({
    id: p.id, name: (Array.isArray(p.users) ? p.users[0]?.name : p.users?.name) ?? "Profissional", specialtyId: p.specialty_id,
    council: p.council, bio: p.bio ?? "", rating: Number(p.rating ?? 0),
    reviews: Number(p.reviews ?? 0), priceCents: Number(p.price_cents ?? 0),
    approved: true, online: Boolean(p.online), nextSlots: [],
  }));
  return NextResponse.json({ professionals, demo: false });
}
