import { NextResponse } from "next/server";
import { SPECIALTIES } from "@/lib/data";
// GET /api/specialties — catálogo de especialidades.
export async function GET() { return NextResponse.json({ specialties: SPECIALTIES }); }
