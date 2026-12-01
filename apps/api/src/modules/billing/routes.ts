import type { FastifyPluginAsync } from "fastify";
import { errorResponseSchema } from "../../shared/errors.js";
import { emptyObject } from "../../shared/http-schemas.js";
import { captureRawBody } from "../../shared/raw-body.js";
import { processStripeWebhook, startCheckout } from "./payments.js";
import { checkoutResponse, invoiceDetailResponse, invoiceListResponse, invoiceParams, invoiceQuery, payoutListResponse,
  payoutParams, payoutQuery, payoutResponse, webhookResponse } from "./schemas.js";
import { listInvoices, listPayouts, readInvoiceDetail, readPayout, type InvoiceQuery, type PageQuery } from "./service.js";
import type { StripeAdapter } from "./stripe.js";

export type BillingOptions = { stripe: StripeAdapter | null; webOrigin: string };
type InvoiceParams = { invoiceId: string };
const errors = { "4xx": errorResponseSchema, "5xx": errorResponseSchema };

export const billingRoutes: FastifyPluginAsync<BillingOptions> = async (app, { stripe, webOrigin }) => {
  const auth = { onRequest: app.authenticate };
  const invoiceById = { params: invoiceParams, querystring: emptyObject };
  app.get<{ Querystring: InvoiceQuery }>("/invoices", {
    ...auth, schema: { querystring: invoiceQuery, response: { 200: invoiceListResponse, ...errors } },
  }, (request) => listInvoices(app.prisma, request.user!, request.query));
  app.get<{ Params: InvoiceParams }>("/invoices/:invoiceId", {
    ...auth, schema: { ...invoiceById, response: { 200: invoiceDetailResponse, ...errors } },
  }, async (request) => ({ data: await readInvoiceDetail(app.prisma, request.user!, request.params.invoiceId) }));
  app.post<{ Params: InvoiceParams }>("/invoices/:invoiceId/checkout", {
    ...auth,
    preValidation: async (request) => { if (request.body === undefined) request.body = {}; },
    schema: { ...invoiceById, body: emptyObject, response: { 200: checkoutResponse, ...errors } },
  }, async (request) => ({ data: await startCheckout(app, stripe, webOrigin, request.user!, request.params.invoiceId) }));

  app.post("/webhooks/stripe", {
    preParsing: captureRawBody,
    // Stripe controls the event envelope. Only the verified bytes are used for settlement.
    schema: { querystring: emptyObject, body: { type: "object", additionalProperties: true },
      response: { 200: webhookResponse, ...errors } },
  }, async (request) => {
    const signature = request.headers["stripe-signature"];
    await processStripeWebhook(app, stripe, request.rawBody, typeof signature === "string" ? signature : undefined);
    return { data: { received: true } };
  });

  app.get<{ Querystring: PageQuery }>("/payout-statements", {
    ...auth, schema: { querystring: payoutQuery, response: { 200: payoutListResponse, ...errors } },
  }, (request) => listPayouts(app.prisma, request.user!, request.query));
  app.get<{ Params: { statementId: string } }>("/payout-statements/:statementId", {
    ...auth, schema: { params: payoutParams, querystring: emptyObject, response: { 200: payoutResponse, ...errors } },
  }, async (request) => ({ data: await readPayout(app.prisma, request.user!, request.params.statementId) }));
};
