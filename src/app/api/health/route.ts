import { NextResponse } from "next/server";
import { mercadoPagoConfigured, videoProvider } from "@/lib/integrations";
import { supabaseConfigured } from "@/lib/supabase";
// GET /api/health — estado das integrações (sem expor segredos).
export async function GET() {
  return NextResponse.json({ ok: supabaseConfigured, service: "Connect Med", mode: supabaseConfigured ? "supabase" : "configuracao-ausente", video: videoProvider(), mercadoPago: mercadoPagoConfigured, time: new Date().toISOString() });
}
