import type { Load } from "../loads/types";
import { distanceKm, type Point } from "../loads/distance";
import type { Checkpoint, ShipmentDetail } from "./types";

export function journey(load: Load, checkpoints: Checkpoint[], arrived: boolean) {
  const pickup: Point = [load.pickupLat, load.pickupLng];
  const delivery: Point = [load.deliveryLat, load.deliveryLng];
  const latest = checkpoints.findLast(({ kind }) => kind === "GPS");
  const total = distanceKm(pickup, delivery);
  const position: Point = latest && latest.latitude !== null && latest.longitude !== null ? [latest.latitude, latest.longitude] : pickup;
  const left = arrived ? 0 : Math.min(total, distanceKm(position, delivery));
  return { total: Math.round(total), left: Math.round(left), done: Math.round(total) - Math.round(left), share: total ? 1 - left / total : 1 };
}

function duration(milliseconds: number) {
  const minutes = Math.floor(milliseconds / 60_000);
  const parts = [[Math.floor(minutes / 1_440), "d"], [Math.floor(minutes / 60) % 24, "h"], [minutes % 60, "min"]] as const;
  return parts.filter(([amount]) => amount).slice(0, 2).map(([amount, unit]) => `${amount} ${unit}`).join(" ");
}

/** How the arrival, recorded or estimated, compares with the deliver-by time. */
export function deadlineMargin({ load, deliveryArrivedAt, currentEtaAt }: ShipmentDetail) {
  const arrival = deliveryArrivedAt ?? currentEtaAt;
  if (!arrival) return null;
  const margin = Date.parse(load.deliveryBy) - Date.parse(arrival);
  const late = margin < 0;
  const gap = duration(Math.abs(margin));
  const text = gap ? `${gap} ${late ? "after" : "before"} the deadline` : "right at the deadline";
  return { late, text: deliveryArrivedAt ? `Arrived ${text}` : text[0].toUpperCase() + text.slice(1) };
}
