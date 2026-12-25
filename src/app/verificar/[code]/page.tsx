import { createClient } from "@supabase/supabase-js";

// Verificação pública da receita (QR Code): mostra apenas status de
// autenticidade, data, conselho do profissional e iniciais do paciente.
// Nunca lista medicamentos, CID ou dados sensíveis (LGPD).
export const dynamic = "force-dynamic";

interface Verification {
  status: "valid" | "revoked";
  signedAt: string | null;
  revokedAt: string | null;
  council: string;
  pdfSha256Partial: string;
  patientInitials: string;
}

export default async function VerificarReceita({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  let verification: Verification | null = null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anonKey) {
    const sb = createClient(url, anonKey);
    const { data } = await sb.rpc("verify_prescription", { p_code: code });
    verification = (data as Verification | null) ?? null;
  }

  return (
    <div className="py-12">
      <div className="card max-w-xl mx-auto">
        <p className="font-display font-extrabold text-lg">
          Connect <span className="text-brand">Med</span>
          <span className="text-sm font-sans font-medium text-slate-500"> · Verificação de receita</span>
        </p>
        {!verification ? (
          <p className="mt-5 text-slate-600">
            Código <strong>{code}</strong> não encontrado. Confira o código impresso na receita.
          </p>
        ) : verification.status === "revoked" ? (
          <>
            <p className="mt-5 text-2xl font-extrabold text-red-600">REVOGADA</p>
            <p className="mt-2 text-slate-600">
              Esta prescrição foi revogada pelo profissional
              {verification.revokedAt
                ? ` em ${new Date(verification.revokedAt).toLocaleString("pt-BR")}`
                : ""}. Não utilize esta receita.
            </p>
          </>
        ) : (
          <>
            <p className="mt-5 text-2xl font-extrabold text-emerald-700">Receita válida ✓</p>
            <dl className="mt-4 grid gap-3 text-sm">
              <div><dt className="font-bold">Emitida em</dt>
                <dd className="text-slate-600">{verification.signedAt ? new Date(verification.signedAt).toLocaleString("pt-BR") : "—"}</dd></div>
              <div><dt className="font-bold">Profissional (conselho)</dt>
                <dd className="text-slate-600">{verification.council}</dd></div>
              <div><dt className="font-bold">Paciente (iniciais)</dt>
                <dd className="text-slate-600">{verification.patientInitials || "—"}</dd></div>
              <div><dt className="font-bold">Integridade (SHA-256 parcial)</dt>
                <dd className="text-slate-600 font-mono">{verification.pdfSha256Partial || "—"}</dd></div>
            </dl>
          </>
        )}
        <p className="mt-6 text-xs text-slate-400">
          Por privacidade, esta página não mostra medicamentos nem dados do paciente.
        </p>
      </div>
    </div>
  );
}
