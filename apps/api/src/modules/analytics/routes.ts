import type { FastifyPluginAsync } from "fastify";
import { analyticsQuery, analyticsResponse } from "./schemas.js";
import { readAnalytics, type AnalyticsQuery } from "./service.js";

export const analyticsRoutes: FastifyPluginAsync = async (app) => {
  for (const report of ["lane-rates", "transit-times", "carrier-scorecards", "market-context"] as const) {
    app.get<{ Querystring: AnalyticsQuery }>(`/analytics/${report}`, {
      onRequest: app.authenticate,
      preHandler: app.authorize("ADMIN"),
      schema: { querystring: analyticsQuery, response: analyticsResponse(report) },
    }, async (request) => {
      return { data: await readAnalytics(app.prisma, request.user, report, request.query) };
    });
  }
};
