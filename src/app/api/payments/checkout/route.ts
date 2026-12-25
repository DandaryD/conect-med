import { NextResponse } from "next/server";
import { createMercadoPagoCheckout, mercadoPagoConfigured } from "@/lib/integrations";
import { supabaseConfigured } from "@/lib/supabase";
import { isValidEmail, uid } from "@/lib/utils";
// POST /api/payments/checkout — Pix/cartão via Mercado Pago quando há token;
// sem token, checkout DEMO aprovado na hora (nada é cobrado).
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { appointmentId, title, amountCents, method, payerEmail } = body ?? {};
  if (!appointmentId || !Number.isInteger(amountCents) || amountCents <= 0) {
    return NextResponse.json({ error: "appointmentId e amountCents (inteiro > 0) são obrigatórios" }, { status: 400 });
  }
  if (!["pix", "card"].includes(method)) return NextResponse.json({ error: "method deve ser pix ou card" }, { status: 400 });
  if (!isValidEmail(payerEmail ?? "")) return NextResponse.json({ error: "payerEmail inválido" }, { status: 400 });

  if (mercadoPagoConfigured) {
    try {
      const { preferenceId, checkoutUrl } = await createMercadoPagoCheckout({ appointmentId, title: title ?? "Consulta Connect Med", amountCents, payerEmail });
      return NextResponse.json({ provider: "mercado_pago", preferenceId, checkoutUrl, status: "pending" });
    } catch {
      return NextResponse.json({ error: "Falha ao criar checkout no Mercado Pago" }, { status: 502 });
    }
  }
  // Produção nunca aprova pagamento demo: sem Mercado Pago ligado, a
  // consulta fica reservada com pagamento pendente e nada é cobrado.
  if (supabaseConfigured) {
    return NextResponse.json(
      { error: "Pagamento online ainda não liberado. Nenhuma cobrança foi feita; sua consulta ficou reservada aguardando pagamento.", status: "pending" },
      { status: 501 },
    );
  }
  return NextResponse.json({ provider: "demo", paymentId: uid("pay"), status: "paid", method, amountCents });
}
