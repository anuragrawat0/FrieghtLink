import type { FastifyPluginAsync } from "fastify";
import { errorResponseSchema } from "../../shared/errors.js";
import { emptyObject } from "../../shared/http-schemas.js";
import { overviewResponse } from "./schemas.js";
import { readOverview } from "./service.js";

export const overviewRoutes: FastifyPluginAsync = async (app) => {
  app.get("/overview", {
    onRequest: app.authenticate, preHandler: app.authorize("SHIPPER"),
    schema: { querystring: emptyObject, response: { 200: overviewResponse, "4xx": errorResponseSchema, "5xx": errorResponseSchema } },
  }, async (request) => ({ data: await readOverview(app.prisma, request.user!) }));
};
