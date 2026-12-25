import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { PROFESSIONALS, SPECIALTIES, professionalHasSpecialty } from "@/lib/data";
import { supabaseConfigured } from "@/lib/supabase";
import { freeSlots } from "@/lib/booking";
// GET /api/professionals?especialidade=clinica-geral — profissionais aprovados.
// O profissional pode atuar em várias especialidades (specialty_ids): ele
// aparece em cada uma. Produção: linhas reais do Supabase; se a leitura
// falhar, lista vazia — nunca o catálogo demo.
type Row = { id: string; specialty_id: string; specialty_ids?: string[] | null; council: string; bio: string | null;
  rating: number | null; reviews: number | null; price_cents: number | null;
  online: boolean | null; users: { name: string } | { name: string }[] | null };

export async function GET(req: Request) {
  const specParam = new URL(req.url).searchParams.get("especialidade");
  const spec = specParam && SPECIALTIES.some((s) => s.id === specParam) ? specParam : null;
  if (!supabaseConfigured) {
    const professionals = PROFESSIONALS.filter((p) => p.approved && (!spec || professionalHasSpecialty(p, spec)));
    return NextResponse.json({ professionals, demo: true });
  }
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  let query = sb.from("professionals")
    .select("id,specialty_id,specialty_ids,council,bio,rating,reviews,price_cents,online,users(name)")
    .eq("approved", true).eq("status", "approved");
  if (spec) query = query.or(`specialty_id.eq.${spec},specialty_ids.cs.{${spec}}`);
  let result = await query;
  if (result.error && (result.error.code === "42703" || /specialty_ids/.test(result.error.message ?? ""))) {
    // Migration das especialidades múltiplas ainda não aplicada: volta à
    // coluna única em vez de quebrar a listagem pública.
    let fallback = sb.from("professionals")
      .select("id,specialty_id,council,bio,rating,reviews,price_cents,online,users(name)")
      .eq("approved", true).eq("status", "approved");
    if (spec) fallback = fallback.eq("specialty_id", spec);
    result = await fallback as unknown as typeof result;
  }
  if (result.error) return NextResponse.json({ professionals: [], demo: false, error: "Profissionais indisponíveis no momento." });
  const professionals = ((result.data ?? []) as unknown as Row[]).map((p) => ({
    id: p.id, name: (Array.isArray(p.users) ? p.users[0]?.name : p.users?.name) ?? "Profissional",
    specialtyId: p.specialty_id,
    specialtyIds: Array.isArray(p.specialty_ids) && p.specialty_ids.length ? p.specialty_ids : [p.specialty_id].filter(Boolean),
    council: p.council, bio: p.bio ?? "", rating: Number(p.rating ?? 0),
    reviews: Number(p.reviews ?? 0), priceCents: Number(p.price_cents ?? 0),
    approved: true, online: Boolean(p.online),
    nextSlots: freeSlots(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })),
  }));
  return NextResponse.json({ professionals, demo: false });
}
