// Assinatura plugável da prescrição.
// SHA-256 prova integridade, NÃO validade jurídica: prescrição digital
// válida no Brasil exige assinatura qualificada ICP-Brasil (PAdES).
// O provedor local é só para dev/teste, marcado no PDF e nos metadados
// como SEM VALIDADE JURÍDICA. Em produção ele só roda se for ligado de
// propósito com SIGNATURE_PROVIDER=dev_local (ambiente de teste).

export interface SignerInfo {
  professionalName: string;
  council: string;
}

export interface SignatureResult {
  signedPdf: Uint8Array;
  providerName: string;
  metadata: Record<string, unknown>;
}

export interface SignatureProvider {
  readonly name: string;
  signPdf(pdf: Uint8Array, signer: SignerInfo): Promise<SignatureResult>;
}

export class DevLocalSignatureProvider implements SignatureProvider {
  readonly name = "dev_local";
  async signPdf(pdf: Uint8Array, signer: SignerInfo): Promise<SignatureResult> {
    return {
      signedPdf: pdf,
      providerName: this.name,
      metadata: {
        testEnvironment: true,
        legalValidity: false,
        warning: "AMBIENTE DE TESTE — SEM VALIDADE JURÍDICA",
        signerName: signer.professionalName,
        council: signer.council,
      },
    };
  }
}

export function getSignatureProvider(
  env: Record<string, string | undefined> = process.env,
): SignatureProvider {
  const configured = env.SIGNATURE_PROVIDER?.trim();
  if (configured === "icp_brasil") {
    // Ponto de extensão: plugar aqui o provedor ICP-Brasil (A1/A3 ou
    // assinatura em nuvem) quando houver certificado/credencial.
    throw new Error(
      "Provedor ICP-Brasil ainda não configurado: falta certificado/credencial de assinatura.",
    );
  }
  if (configured === "dev_local") return new DevLocalSignatureProvider();
  if (env.NODE_ENV === "production") {
    throw new Error(
      "Assinatura bloqueada em produção: configure um provedor ICP-Brasil " +
        "(SIGNATURE_PROVIDER=icp_brasil) ou, só para teste, SIGNATURE_PROVIDER=dev_local.",
    );
  }
  return new DevLocalSignatureProvider();
}

export function isTestSignature(providerName: string | null | undefined): boolean {
  return providerName === "dev_local";
}
