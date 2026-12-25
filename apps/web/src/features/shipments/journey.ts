import type { Load } from "../loads/LoadForm";
import type { Checkpoint, ShipmentDetail } from "./types";

type Point = readonly [latitude: number, longitude: number];

/** Straight-line kilometres, with the same earth radius the API uses for the ETA. */
function distance([fromLat, fromLng]: Point, [toLat, toLng]: Point) {
  const radians = Math.PI / 180;
  const a = Math.sin((toLat - fromLat) * radians / 2) ** 2 +
    Math.cos(fromLat * radians) * Math.cos(toLat * radians) * Math.sin((toLng - fromLng) * radians / 2) ** 2;
  return 2 * 6_371 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function journey(load: Load, checkpoints: Checkpoint[], arrived: boolean) {
  const pickup: Point = [load.pickupLat, load.pickupLng];
  const delivery: Point = [load.deliveryLat, load.deliveryLng];
  const latest = checkpoints.findLast(({ kind }) => kind === "GPS");
  const total = distance(pickup, delivery);
  const position: Point = latest && latest.latitude !== null && latest.longitude !== null ? [latest.latitude, latest.longitude] : pickup;
  const left = arrived ? 0 : Math.min(total, distance(position, delivery));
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
