import { NextResponse } from "next/server";
import { mercadoPagoConfigured, videoProvider } from "@/lib/integrations";
import { supabaseConfigured } from "@/lib/supabase";
// GET /api/health — estado das integrações (sem expor segredos).
export async function GET() {
  return NextResponse.json({ ok: true, service: "Connect Med", mode: supabaseConfigured ? "supabase" : "demo", video: videoProvider(), mercadoPago: mercadoPagoConfigured, time: new Date().toISOString() });
}
