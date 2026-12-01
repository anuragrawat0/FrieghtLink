import Stripe from "stripe";
import type { AppConfig } from "../../config.js";

export type CheckoutSession = Pick<Stripe.Checkout.Session,
  "id" | "object" | "amount_total" | "currency" | "livemode" | "mode" | "client_reference_id" | "metadata" |
  "status" | "payment_status" | "payment_intent" | "url" | "expires_at">;

export type CheckoutReservation = {
  id: string; invoiceId: string; amountCents: number; currency: string; checkoutExpiresAt: Date;
};

export type StripeAdapter = {
  createSession(reservation: CheckoutReservation, webOrigin: string): Promise<CheckoutSession>;
  retrieveSession(id: string): Promise<CheckoutSession>;
  verifyWebhook(rawBody: Buffer, signature: string): { type: string; livemode: boolean; data: { object: unknown } };
};

export function createStripeAdapter(config: NonNullable<AppConfig["stripe"]>): StripeAdapter {
  const stripe = new Stripe(config.secretKey, { maxNetworkRetries: 1, timeout: 10_000 });
  return {
    createSession(payment, webOrigin) {
      const invoiceUrl = new URL(`/shipper/invoices/${payment.invoiceId}`, webOrigin);
      return stripe.checkout.sessions.create({
        mode: "payment", payment_method_types: ["card"],
        line_items: [{ quantity: 1, price_data: {
          unit_amount: payment.amountCents, currency: payment.currency.toLowerCase(), product_data: { name: "FreightLink invoice" },
        } }],
        adaptive_pricing: { enabled: false }, automatic_tax: { enabled: false }, allow_promotion_codes: false,
        expires_at: Math.floor(payment.checkoutExpiresAt.getTime() / 1_000),
        client_reference_id: payment.id,
        metadata: { integration: "freightlink", paymentId: payment.id, invoiceId: payment.invoiceId },
        success_url: `${invoiceUrl}?checkout=success`, cancel_url: `${invoiceUrl}?checkout=cancelled`,
      }, { idempotencyKey: `checkout:${payment.id}` });
    },
    retrieveSession: (id) => stripe.checkout.sessions.retrieve(id),
    verifyWebhook: (body, signature) => stripe.webhooks.constructEvent(body, signature, config.webhookSecret),
  };
}
