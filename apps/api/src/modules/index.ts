import type { FastifyPluginAsync } from "fastify";
import { analyticsRoutes } from "./analytics/routes.js";
import { authRoutes } from "./auth/routes.js";
import { bidRoutes } from "./bids/routes.js";
import { billingRoutes, type BillingOptions } from "./billing/routes.js";
import { carriersRoutes } from "./carriers/routes.js";
import { loadsRoutes } from "./loads/routes.js";
import { overviewRoutes } from "./overview/routes.js";
import { shipmentRoutes } from "./shipments/routes.js";
import { usersRoutes } from "./users/routes.js";

// Register business modules here. Their paths are relative to /api/v1.
export const registerModules: FastifyPluginAsync<BillingOptions> = async (app, billing) => {
  app.register(authRoutes);
  app.register(usersRoutes);
  app.register(carriersRoutes);
  app.register(loadsRoutes);
  app.register(bidRoutes);
  app.register(shipmentRoutes);
  app.register(billingRoutes, { stripe: billing.stripe, webOrigin: billing.webOrigin });
  app.register(analyticsRoutes);
  app.register(overviewRoutes);
};
