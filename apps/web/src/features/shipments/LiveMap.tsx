"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "../../components/ui/skeleton";
import { trailOf } from "./read-checkpoints";
import type { Checkpoint, ShipmentDetail } from "./types";

const ShipmentMap = dynamic(() => import("./ShipmentMap"), { ssr: false, loading: () => <Skeleton className="late absolute inset-0 rounded-none" /> });

/** Fills its positioned parent. `still` is for a tile: no labels, no controls, nothing to drag. */
export function LiveMap({ shipment: { load, status, deliveryArrivedAt }, checkpoints, still }: { shipment: ShipmentDetail; checkpoints: Checkpoint[]; still?: boolean }) {
  return <ShipmentMap className="absolute inset-0" still={still} pickup={[load.pickupLat, load.pickupLng]} delivery={[load.deliveryLat, load.deliveryLng]}
    trail={trailOf(checkpoints)} arrived={deliveryArrivedAt !== null} live={status !== "DELIVERED"} cities={{ pickup: load.pickupCity, delivery: load.deliveryCity }} />;
}
