import type { PrismaClient } from "../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../../plugins/auth.js";
import { AppError } from "../../shared/errors.js";
import { withReadSnapshot } from "../../shared/transactions.js";
import { readInvoiceOverview } from "../billing/service.js";
import { readBidOverview } from "../bids/service.js";
import { readLoadOverview } from "../loads/service.js";
import { readShipmentOverview } from "../shipments/service.js";

/** Everything on a shipper's overview, as it was at one moment. Each part is a fixed number of queries, whatever the number of loads and bids. */
export async function readOverview(prisma: PrismaClient, user: AuthenticatedUser) {
  if (user.role !== "SHIPPER") throw new AppError(403, "FORBIDDEN", "This action is only available to shippers.");
  const { bids, shipments, invoices, loads } = await withReadSnapshot(prisma, async (tx) => ({
    bids: await readBidOverview(tx, user.id),
    shipments: await readShipmentOverview(tx, user.id),
    invoices: await readInvoiceOverview(tx, user.id),
    loads: await readLoadOverview(tx, user.id),
  }));
  return {
    openLoads: loads.open, activeBids: bids.active, inTransit: shipments.inTransit, completedLoads: loads.completed,
    unpaidInvoices: invoices.count, amountToPayCents: invoices.amountCents,
    punctuality: { arrivals: shipments.arrivals, onTime: shipments.onTime },
    nextArrival: shipments.nextArrival,
    attention: { offerCount: bids.waiting, offers: bids.offers, invoices: invoices.newest },
    recentLoads: loads.recent,
  };
}
