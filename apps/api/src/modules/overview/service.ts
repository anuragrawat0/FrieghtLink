import type { Prisma } from "../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../../plugins/auth.js";
import { AppError } from "../../shared/errors.js";
import { readInvoiceOverview } from "../billing/service.js";
import { readBidOverview } from "../bids/service.js";
import { readLoadOverview } from "../loads/service.js";
import { readShipmentOverview } from "../shipments/service.js";

/** Everything on a shipper's overview. Each part is a fixed number of queries, whatever the number of loads and bids. */
export async function readOverview(db: Prisma.TransactionClient, user: AuthenticatedUser) {
  if (user.role !== "SHIPPER") throw new AppError(403, "FORBIDDEN", "This action is only available to shippers.");
  const [loads, bids, shipments, invoices] = await Promise.all([
    readLoadOverview(db, user.id), readBidOverview(db, user.id), readShipmentOverview(db, user.id), readInvoiceOverview(db, user.id),
  ]);
  return {
    openLoads: loads.open, activeBids: bids.active, inTransit: shipments.inTransit, completedLoads: loads.completed,
    unpaidInvoices: invoices.count, amountToPayCents: invoices.amountCents,
    punctuality: { arrivals: shipments.arrivals, onTime: shipments.onTime },
    nextArrival: shipments.nextArrival,
    attention: { offerCount: bids.waiting, offers: bids.offers, invoices: invoices.newest },
    recentLoads: loads.recent,
  };
}
