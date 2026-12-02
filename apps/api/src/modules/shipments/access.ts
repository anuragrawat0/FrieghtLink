import type { Prisma } from "../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../../plugins/auth.js";

export function shipmentReadScope(user: AuthenticatedUser): Prisma.ShipmentWhereInput {
  if (user.role === "SHIPPER") return { load: { shipperId: user.id } };
  if (user.role === "CARRIER") return { carrierProfile: { userId: user.id } };
  return {};
}

export async function canReadShipment(prisma: Prisma.TransactionClient, user: AuthenticatedUser, shipmentId: string): Promise<boolean> {
  const shipment = await prisma.shipment.findFirst({
    where: { id: shipmentId, ...shipmentReadScope(user) }, select: { id: true },
  });
  return shipment !== null;
}

export type ShipmentBillingContext = {
  carrierProfileId: string;
  display: {
    shipperDisplayName: string; carrierDisplayName: string; loadDescription: string;
    pickupCity: string; pickupRegion: string; deliveryCity: string; deliveryRegion: string;
  };
};

export async function readShipmentBillingContexts(
  db: Prisma.TransactionClient, user: AuthenticatedUser, shipmentIds: string[],
) {
  const shipments = await db.shipment.findMany({
    where: { id: { in: shipmentIds }, ...shipmentReadScope(user) },
    select: {
      id: true,
      carrierProfileId: true,
      carrierProfile: { select: { user: { select: { displayName: true } } } },
      load: { select: {
        description: true, pickupCity: true, pickupRegion: true, deliveryCity: true, deliveryRegion: true,
        shipper: { select: { displayName: true } },
      } },
    },
  });
  return new Map<string, ShipmentBillingContext>(shipments.map(({ id, carrierProfileId, carrierProfile, load }) => [id, {
    carrierProfileId,
    display: {
      shipperDisplayName: load.shipper.displayName, carrierDisplayName: carrierProfile.user.displayName,
      pickupCity: load.pickupCity, pickupRegion: load.pickupRegion,
      deliveryCity: load.deliveryCity, deliveryRegion: load.deliveryRegion, loadDescription: load.description,
    },
  }]));
}
