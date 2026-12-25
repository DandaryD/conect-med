import { NextResponse } from "next/server";
import { buildSoapTemplateSummary, type SoapSummaryInput } from "@/lib/soap";

// POST /api/ia/resumo-soap
// Gera rascunho estruturado SOAP (Subjetivo, Objetivo, Avaliação, Plano).
// Quando GEMINI_API_KEY está configurada, usa a API do Gemini; caso contrário,
// retorna um rascunho clínico estruturado localmente (custo zero no MVP).
export async function POST(request: Request) {
  let body: SoapSummaryInput = {};
  try {
    body = (await request.json()) as SoapSummaryInput;
  } catch {
    return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
  }

  const reason = typeof body.reason === "string" ? body.reason.slice(0, 1000) : "";
  const transcript = typeof body.transcript === "string" ? body.transcript.slice(0, 12000) : "";
  const specialtyName = typeof body.specialtyName === "string" ? body.specialtyName.slice(0, 120) : "";

  const fallback = buildSoapTemplateSummary({ reason, transcript, specialtyName });
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || (!reason.trim() && !transcript.trim())) {
    return NextResponse.json(fallback);
  }

  try {
    const prompt = [
      "Você é um assistente de documentação clínica para médicos brasileiros.",
      "Transforme as informações abaixo em JSON válido com as chaves exatas:",
      '{"cid10":"","subjetivo":"","objetivo":"","avaliacao":"","plano":""}',
      "Regras: não invente dados clínicos não relatados; seja objetivo e técnico; escreva em português do Brasil; deixe cid10 vazio se não houver base clara.",
      specialtyName ? `Especialidade: ${specialtyName}` : "",
      reason ? `Motivo da consulta: ${reason}` : "",
      transcript ? `Transcrição/notas: ${transcript}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
      }
    );

    if (!res.ok) return NextResponse.json(fallback);
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return NextResponse.json(fallback);

    const parsed = JSON.parse(rawText) as Partial<typeof fallback>;
    return NextResponse.json({
      cid10: typeof parsed.cid10 === "string" ? parsed.cid10 : fallback.cid10,
      subjetivo: typeof parsed.subjetivo === "string" && parsed.subjetivo.trim() ? parsed.subjetivo : fallback.subjetivo,
      objetivo: typeof parsed.objetivo === "string" && parsed.objetivo.trim() ? parsed.objetivo : fallback.objetivo,
      avaliacao: typeof parsed.avaliacao === "string" && parsed.avaliacao.trim() ? parsed.avaliacao : fallback.avaliacao,
      plano: typeof parsed.plano === "string" && parsed.plano.trim() ? parsed.plano : fallback.plano,
      origem: "ia",
      aviso: "Rascunho gerado por IA. Revisão e validação do médico são obrigatórias antes de salvar no prontuário.",
    });
  } catch {
    return NextResponse.json(fallback);
  }
}
