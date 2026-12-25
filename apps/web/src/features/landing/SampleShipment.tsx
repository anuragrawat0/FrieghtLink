"use client";

import { MotionConfig } from "motion/react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Sidebar } from "../auth/Sidebar";
import { CarrierTracking } from "../shipments/CarrierTracking";
import { ShipmentView } from "../shipments/ShipmentView";
import type { Checkpoint, ShipmentDetail } from "../shipments/types";

function at(hours: number, minutes: number, day = 0) {
  const date = new Date();
  date.setDate(date.getDate() + day);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

const positions = [
  { place: "South Bend, IN", latitude: 41.6764, longitude: -86.252, occurredAt: at(9, 40), eta: at(15, 17) },
  { place: "Plymouth, IN", latitude: 41.3436, longitude: -86.3097, occurredAt: at(10, 55), eta: at(15, 18) },
  { place: "Fort Wayne, IN", latitude: 41.0793, longitude: -85.1394, occurredAt: at(12, 2), eta: at(15, 18) },
  { place: "Lima, OH", latitude: 40.7426, longitude: -84.1052, occurredAt: at(13, 4), eta: at(15, 23) },
];
const milestone = (kind: Checkpoint["kind"], occurredAt: string): Checkpoint => ({ id: kind, kind, occurredAt, latitude: null, longitude: null });
const position = ({ place, latitude, longitude, occurredAt }: (typeof positions)[number]): Checkpoint => ({ id: place, kind: "GPS", occurredAt, latitude, longitude });

const shipment: ShipmentDetail = {
  id: "bd01bac4-0000-4000-8000-000000000000", loadId: "sample", acceptedBidId: "sample", acceptedRevision: 3, acceptedRateCents: 110_000, status: "IN_TRANSIT",
  assignedAt: at(16, 15, -1), deliveryArrivedAt: null, deliveredAt: null, currentEtaAt: positions[2].eta, proofOfDelivery: null, invoiceId: null,
  load: {
    id: "sample", shipperId: "sample", status: "ASSIGNED", isSample: true, createdAt: at(12, 0, -2), updatedAt: at(12, 0, -2),
    description: "Palletized paper goods, 18 pallets", pickupReadyAt: at(8, 0), deliveryBy: at(18, 0),
    pickupCity: "Chicago", pickupRegion: "IL", pickupLat: 41.8781, pickupLng: -87.6298,
    deliveryCity: "Columbus", deliveryRegion: "OH", deliveryLat: 39.9612, deliveryLng: -82.9988,
  },
};
const start = {
  shipment,
  checkpoints: [milestone("ASSIGNED", shipment.assignedAt), milestone("PICKUP_ARRIVAL", at(7, 48)), milestone("PICKED_UP", at(8, 26)), ...positions.slice(0, 3).map(position)],
};
const placeName = (latitude: number) => positions.find((entry) => entry.latitude === latitude)?.place ?? "";

/** The app's own tracking screen on local data. Nothing here calls the API. */
export default function SampleShipment() {
  const [view, setView] = useState(start);

  function advance(checkpoint: Checkpoint, change: Partial<ShipmentDetail>) {
    setView((current) => ({ shipment: { ...current.shipment, ...change }, checkpoints: [...current.checkpoints, checkpoint] }));
  }

  return <MotionConfig reducedMotion="user">
    <div className="flex h-full">
      <div inert className="hidden w-60 shrink-0 border-r bg-surface lg:block">
        <Sidebar role="CARRIER" pathname="/carrier/shipments/sample" prefetch={false} pillId="sample-pill" account={{ name: "North Ridge Freight", detail: "Carrier, approved" }} />
      </div>
      <div className="min-w-0 flex-1 p-[clamp(1.25rem,2.4vw,2rem)]">
        <ShipmentView shipment={view.shipment} checkpoints={view.checkpoints} placeName={placeName}>
          {view.shipment.status === "DELIVERED" ? <Button variant="outline" className="w-full" onClick={() => setView(start)}>Start again</Button>
            : <CarrierTracking shipment={view.shipment} checkpoints={view.checkpoints} gpsSteps={positions.length} samplePhoto="dock-photo.jpg"
              onCheckpoint={({ kind }, { onSuccess }) => {
                if (kind === "GPS") {
                  const next = positions[view.checkpoints.filter((checkpoint) => checkpoint.kind === "GPS").length];
                  advance(position(next), { currentEtaAt: next.eta });
                } else advance(milestone(kind, at(15, 19)), { deliveryArrivedAt: at(15, 19) });
                onSuccess();
              }}
              onProof={(_, { onSuccess }) => {
                advance(milestone("DELIVERED", at(17, 49)), { status: "DELIVERED", deliveredAt: at(17, 49), currentEtaAt: null });
                onSuccess();
              }} />}
        </ShipmentView>
      </div>
    </div>
  </MotionConfig>;
}
