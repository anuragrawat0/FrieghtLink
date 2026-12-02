import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../../plugins/auth.js";
import { AppError } from "../../shared/errors.js";
import { readFafTruckLane } from "./faf.js";
import type { AnalyticsReport } from "./schemas.js";

export type AnalyticsQuery = { from: string; to: string; source?: "live" | "sample" };
const maxRangeMs = 366 * 86_400_000;
type LaneRow = {
  pickupCity: string; pickupRegion: string; deliveryCity: string; deliveryRegion: string; shipmentCount: number;
};

const averageTransit = Prisma.sql`ROUND(AVG(transit_seconds))::integer AS "averageTransitSeconds"`;
const laneGrouping = Prisma.sql`
  GROUP BY "pickupCity", "pickupRegion", "deliveryCity", "deliveryRegion"
  ORDER BY "pickupCity", "pickupRegion", "deliveryCity", "deliveryRegion"`;

function laneReport(metric?: Prisma.Sql) {
  return Prisma.sql`
    SELECT "pickupCity", "pickupRegion", "deliveryCity", "deliveryRegion",
           COUNT(*)::integer AS "shipmentCount" ${metric ? Prisma.sql`, ${metric}` : Prisma.empty}
    FROM cohort
    ${laneGrouping}`;
}

const reports = {
  "lane-rates": laneReport(Prisma.sql`ROUND(AVG("acceptedRateCents"))::integer AS "averageRateCents"`),
  "transit-times": laneReport(averageTransit),
  "market-context": laneReport(),
  "carrier-scorecards": Prisma.sql`
    SELECT cohort."carrierProfileId", u."displayName" AS "carrierDisplayName",
           COUNT(*)::integer AS "deliveredCount",
           (COUNT(*) FILTER (WHERE on_time))::integer AS "onTimeCount",
           ROUND(100.0 * COUNT(*) FILTER (WHERE on_time) / COUNT(*), 1)::double precision AS "onTimePercent",
           ${averageTransit}
    FROM cohort
    JOIN "CarrierProfile" c ON c.id = cohort."carrierProfileId"
    JOIN "User" u ON u.id = c."userId"
    GROUP BY cohort."carrierProfileId", u."displayName"
    ORDER BY "deliveredCount" DESC, cohort."carrierProfileId" ASC`,
};

function withMarketContext(row: LaneRow) {
  const lane = readFafTruckLane(row.pickupRegion, row.deliveryRegion);
  return {
    ...row,
    fafTruckTons: lane ? Math.round(lane.kt * 1_000) : null,
    fafTruckValueUsd: lane ? lane.musd * 1_000_000 : null,
    topCommodity: lane?.top ?? null,
  };
}

export async function readAnalytics(
  prisma: PrismaClient, user: AuthenticatedUser | null, report: AnalyticsReport,
  { from, to, source = "live" }: AnalyticsQuery,
) {
  if (!user || user.role !== "ADMIN") throw new AppError(403, "FORBIDDEN", "This action is unavailable to your role.");

  const start = new Date(from);
  const end = new Date(to);
  const rangeMs = end.getTime() - start.getTime();
  if (!Number.isFinite(rangeMs)) throw new AppError(400, "VALIDATION_ERROR", "The request is invalid.");
  if (rangeMs <= 0 || rangeMs > maxRangeMs) {
    throw new AppError(422, "INVALID_DATE_RANGE", "Choose a start and end in UTC with a range of at most 366 days.");
  }

  const rows = await prisma.$queryRaw<(LaneRow | { deliveredCount: number })[]>`
    WITH cohort AS (
      SELECT s."carrierProfileId", s."acceptedRateCents",
             EXTRACT(EPOCH FROM (s."deliveryArrivedAt" - s."pickedUpAt")) AS transit_seconds,
             s."deliveryArrivedAt" <= l."deliveryBy" AS on_time,
             LOWER(l."pickupCity") COLLATE "C" AS "pickupCity",
             UPPER(l."pickupRegion") COLLATE "C" AS "pickupRegion",
             LOWER(l."deliveryCity") COLLATE "C" AS "deliveryCity",
             UPPER(l."deliveryRegion") COLLATE "C" AS "deliveryRegion"
      FROM "Shipment" s
      JOIN "Load" l ON l.id = s."loadId"
      WHERE s.status = 'DELIVERED' AND s."deliveredAt" >= ${start} AND s."deliveredAt" < ${end}
        AND l."isSample" = ${source === "sample"}
    )
    ${reports[report]}`;

  const shipmentCount = rows.reduce((total, row) => total + ("shipmentCount" in row ? row.shipmentCount : row.deliveredCount), 0);
  return { from, to, source, shipmentCount, rows: report === "market-context" ? (rows as LaneRow[]).map(withMarketContext) : rows };
}
