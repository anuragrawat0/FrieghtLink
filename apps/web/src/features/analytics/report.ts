import { apiFetch } from "../../lib/api";
import { cities } from "../loads/cities";
import type { City } from "../loads/types";

export type Source = "live" | "sample";
type ApiLane = { pickupCity: string; pickupRegion: string; deliveryCity: string; deliveryRegion: string; shipmentCount: number };
type Rate = ApiLane & { averageRateCents: number };
type Transit = ApiLane & { averageTransitSeconds: number };
type Market = ApiLane & { fafTruckTons: number | null; topCommodity: string | null };
export type Scorecard = {
  carrierProfileId: string; carrierDisplayName: string; deliveredCount: number; onTimeCount: number; onTimePercent: number; averageTransitSeconds: number;
};
type ApiReport<T> = { shipmentCount: number; rows: T[] };

export type LaneRow = {
  id: string; from: string; to: string; fromRegion: string; toRegion: string; fromCity?: City; toCity?: City;
  shipments: number; rateCents: number; transitSeconds: number; tons: number | null; commodity: string | null;
};
export type Report = { shipments: number; onTime: number; averageRateCents: number; averageTransitSeconds: number; lanes: LaneRow[]; carriers: Scorecard[] };

// The API groups lanes by lowercase city names. The city list knows how they are written.
const known = new Map(cities.map((city) => [`${city[0].toLowerCase()}, ${city[1]}`, city]));
const titleCase = (name: string) => name.replace(/(^|[\s.-])\p{L}/gu, (start) => start.toUpperCase());
const laneId = (lane: ApiLane) => JSON.stringify([lane.pickupCity, lane.pickupRegion, lane.deliveryCity, lane.deliveryRegion]);

/** Average over shipments, so a busy lane counts for more than a quiet one. */
function weighted(lanes: LaneRow[], value: (lane: LaneRow) => number) {
  const total = lanes.reduce((sum, { shipments }) => sum + shipments, 0);
  return total ? lanes.reduce((sum, lane) => sum + value(lane) * lane.shipments, 0) / total : 0;
}

export async function readReport(query: string, signal: AbortSignal): Promise<Report> {
  const [rates, transits, scorecards, market] = await Promise.all([
    apiFetch<ApiReport<Rate>>(`/analytics/lane-rates?${query}`, { signal }), apiFetch<ApiReport<Transit>>(`/analytics/transit-times?${query}`, { signal }),
    apiFetch<ApiReport<Scorecard>>(`/analytics/carrier-scorecards?${query}`, { signal }), apiFetch<ApiReport<Market>>(`/analytics/market-context?${query}`, { signal }),
  ]);
  const transitOf = new Map(transits.data.rows.map((row) => [laneId(row), row.averageTransitSeconds]));
  const marketOf = new Map(market.data.rows.map((row) => [laneId(row), row]));
  const lanes = rates.data.rows.flatMap((row): LaneRow[] => {
    const id = laneId(row);
    const transitSeconds = transitOf.get(id);
    // A shipment delivered between two of the four reads is in the next refresh.
    if (transitSeconds === undefined) return [];
    const [fromCity, toCity] = [known.get(`${row.pickupCity}, ${row.pickupRegion}`), known.get(`${row.deliveryCity}, ${row.deliveryRegion}`)];
    return [{
      id, fromCity, toCity, from: fromCity?.[0] ?? titleCase(row.pickupCity), to: toCity?.[0] ?? titleCase(row.deliveryCity), fromRegion: row.pickupRegion, toRegion: row.deliveryRegion,
      shipments: row.shipmentCount, rateCents: row.averageRateCents, transitSeconds, tons: marketOf.get(id)?.fafTruckTons ?? null, commodity: marketOf.get(id)?.topCommodity ?? null,
    }];
  }).sort((a, b) => b.shipments - a.shipments || a.id.localeCompare(b.id));
  return {
    shipments: rates.data.shipmentCount, lanes, carriers: scorecards.data.rows, onTime: scorecards.data.rows.reduce((sum, { onTimeCount }) => sum + onTimeCount, 0),
    averageRateCents: weighted(lanes, ({ rateCents }) => rateCents), averageTransitSeconds: weighted(lanes, ({ transitSeconds }) => transitSeconds),
  };
}

export function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const formatDollars = (cents: number) => dollars.format(cents / 100);
export const formatCount = (count: number) => count.toLocaleString("en-US");
