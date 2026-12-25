import { NextResponse } from "next/server";
import { getSupabaseServer, publicBaseUrl } from "@/lib/supabase-server";
import { generatePrescriptionPdf, sha256Hex } from "@/lib/prescription-pdf";
import { getSignatureProvider } from "@/lib/signature";
import type { Prescription } from "@/lib/prescriptions";

// POST /api/prescricoes/:id/assinar
// Fluxo: draft -> signing (RPC, trava anti-concorrência) -> PDF no
// servidor (pdf-lib) -> SignatureProvider -> SHA-256 -> signed.
// Falha em qualquer passo devolve o rascunho e registra sign_failed.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const sb = await getSupabaseServer();
  if (!sb) return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Entre para assinar." }, { status: 401 });

  let provider;
  try {
    provider = getSignatureProvider();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Assinatura indisponível." },
      { status: 503 },
    );
  }

  const { data: begun, error: beginError } = await sb.rpc("begin_sign_prescription", {
    p_prescription_id: id,
  });
  if (beginError) {
    const conflict = /já assinada|em assinatura/.test(beginError.message);
    return NextResponse.json({ error: beginError.message }, { status: conflict ? 409 : 422 });
  }

  try {
    const prescription = begun as Prescription;
    // A data de emissão é gerada aqui e gravada igual no banco, para o
    // PDF regenerado no download conferir com o SHA-256 da assinatura.
    const signedAt = new Date().toISOString();
    const pdf = await generatePrescriptionPdf(
      { ...prescription, status: "signed", signedAt, signatureProvider: provider.name },
      { verifyBaseUrl: publicBaseUrl(request) },
    );
    const signed = await provider.signPdf(pdf, {
      professionalName: prescription.professionalName,
      council: prescription.council,
    });
    const { data: completed, error: completeError } = await sb.rpc(
      "complete_sign_prescription",
      {
        p_prescription_id: id,
        p_pdf_sha256: sha256Hex(signed.signedPdf),
        p_signature_provider: signed.providerName,
        p_signature_metadata: signed.metadata,
        p_signed_at: signedAt,
      },
    );
    if (completeError) throw new Error(completeError.message);
    return NextResponse.json({ prescription: completed });
  } catch (error) {
    await sb.rpc("fail_sign_prescription", {
      p_prescription_id: id,
      p_reason: error instanceof Error ? error.message : "falha na assinatura",
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Falha ao assinar." },
      { status: 500 },
    );
  }
}
