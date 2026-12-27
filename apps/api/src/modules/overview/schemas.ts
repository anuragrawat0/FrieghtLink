import { objectSchema, timestamp, uuid } from "../../shared/http-schemas.js";
import { amountCents } from "../bids/schemas.js";
import { load } from "../loads/schemas.js";

const count = { type: "integer", minimum: 0 } as const;
const text = { type: "string" } as const;
const lane = { pickupCity: text, deliveryCity: text };

export const overviewResponse = objectSchema({ data: objectSchema({
  openLoads: count, activeBids: count, inTransit: count, completedLoads: count, unpaidInvoices: count, amountToPayCents: count,
  punctuality: objectSchema({ arrivals: count, onTime: count }),
  nextArrival: { anyOf: [
    objectSchema({ shipmentId: uuid, currentEtaAt: { anyOf: [timestamp, { type: "null" }] } }), { type: "null" },
  ] },
  attention: objectSchema({
    offerCount: count,
    offers: { type: "array", maxItems: 5, items: objectSchema({
      bidId: uuid, loadId: uuid, carrierDisplayName: text, amountCents, agreed: { type: "boolean" }, firstBid: { type: "boolean" },
      loadDescription: text, ...lane,
    }) },
    invoices: { type: "array", maxItems: 2, items: objectSchema({ id: uuid, totalCents: count, loadDescription: text, ...lane }) },
  }),
  recentLoads: { type: "array", maxItems: 5, items: load },
}) });
