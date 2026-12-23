import { NextResponse } from "next/server";
// GET /api/notifications — no demo as notificações vivem no navegador (localStorage);
// com Supabase, ler da tabela notifications do usuário autenticado.
export async function GET() { return NextResponse.json({ notifications: [], mode: "demo-client" }); }
