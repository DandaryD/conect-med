import { NextResponse } from "next/server";
import { getSupabaseServer, publicBaseUrl } from "@/lib/supabase-server";
import { generatePrescriptionPdf } from "@/lib/prescription-pdf";
import type { Prescription } from "@/lib/prescriptions";

// GET /api/prescricoes/:id/pdf — médico dono (rascunho com marca
// d'água) ou paciente dono (só assinada/revogada, via RPC/RLS).
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const sb = await getSupabaseServer();
  if (!sb) return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Entre para baixar." }, { status: 401 });

  const { data, error } = await sb.rpc("get_prescription", { p_prescription_id: id });
  if (error || !data) {
    return NextResponse.json({ error: "Prescrição não encontrada ou sem acesso." }, { status: 404 });
  }
  const prescription = data as Prescription;
  const isDraft = prescription.status === "draft" || prescription.status === "signing";
  const pdf = await generatePrescriptionPdf(prescription, {
    verifyBaseUrl: publicBaseUrl(request),
    watermark: isDraft ? "RASCUNHO — SEM VALIDADE" : undefined,
  });
  if (!isDraft) {
    await sb.rpc("record_prescription_download", { p_prescription_id: id });
  }
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="receita-connect-med-${prescription.verificationCode ?? prescription.id}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
