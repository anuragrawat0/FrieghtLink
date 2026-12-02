import { errorResponseSchema } from "../../shared/errors.js";
import { objectSchema, timestamp, uuid } from "../../shared/http-schemas.js";

const source = { type: "string", enum: ["live", "sample"], default: "live" } as const;
const text = { type: "string" } as const;
const count = { type: "integer", minimum: 0 } as const;
const lane = {
  pickupCity: text, pickupRegion: text, deliveryCity: text, deliveryRegion: text, shipmentCount: count,
};

export const analyticsQuery = objectSchema({ from: timestamp, to: timestamp, source }, ["from", "to"]);

const rows = {
  "lane-rates": objectSchema({ ...lane, averageRateCents: count }),
  "transit-times": objectSchema({ ...lane, averageTransitSeconds: count }),
  "market-context": objectSchema({
    ...lane,
    fafTruckTons: { ...count, nullable: true },
    fafTruckValueUsd: { ...count, nullable: true },
    topCommodity: { ...text, nullable: true },
  }),
  "carrier-scorecards": objectSchema({
    carrierProfileId: uuid, carrierDisplayName: text, deliveredCount: count, onTimeCount: count,
    onTimePercent: { type: "number", minimum: 0, maximum: 100 }, averageTransitSeconds: count,
  }),
};

export type AnalyticsReport = keyof typeof rows;

export function analyticsResponse(report: AnalyticsReport) {
  return {
    200: objectSchema({ data: objectSchema({
      from: timestamp, to: timestamp, source, shipmentCount: count, rows: { type: "array", items: rows[report] },
    }) }),
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    422: errorResponseSchema,
    500: errorResponseSchema,
  };
}
