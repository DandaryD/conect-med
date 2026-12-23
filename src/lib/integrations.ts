// Integrações preparadas por variáveis de ambiente (sem segredos no código).
// Vídeo: LiveKit ou Daily. Pagamento: Mercado Pago (Pix/cartão).
// Sem variáveis, tudo cai para o modo demo — nada é cobrado e a sala usa câmera local.

export type VideoProvider = "livekit" | "daily" | "demo";
export function videoProvider(): VideoProvider {
  if (process.env.NEXT_PUBLIC_LIVEKIT_URL && process.env.LIVEKIT_API_KEY) return "livekit";
  if (process.env.NEXT_PUBLIC_DAILY_DOMAIN && process.env.DAILY_API_KEY) return "daily";
  return "demo";
}

export const mercadoPagoConfigured = Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN);

/**
 * Cria a preferência de checkout no Mercado Pago (Pix + cartão).
 * Só é chamado no servidor e somente quando o token está configurado;
 * caso contrário a API route devolve um checkout demo.
 */
export async function createMercadoPagoCheckout(input: {
  appointmentId: string; title: string; amountCents: number; payerEmail: string;
}) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.MERCADO_PAGO_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [{ id: input.appointmentId, title: input.title, quantity: 1, unit_price: input.amountCents / 100, currency_id: "BRL" }],
      payer: { email: input.payerEmail },
      external_reference: input.appointmentId,
      back_urls: { success: `${appUrl}/paciente`, failure: `${appUrl}/agendar`, pending: `${appUrl}/paciente` },
      auto_return: "approved",
      payment_methods: { excluded_payment_types: [{ id: "ticket" }] }, // mantém Pix + cartão
    }),
  });
  if (!res.ok) throw new Error(`Mercado Pago respondeu ${res.status}`);
  const data = (await res.json()) as { id: string; init_point: string };
  return { preferenceId: data.id, checkoutUrl: data.init_point };
}
