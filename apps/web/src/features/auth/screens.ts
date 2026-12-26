import { readEarly } from "../ui/use-kept-query";

/** What each screen of the sidebar reads first, by its address. The import also fetches the code of that screen. */
export const screens: Record<string, (signal: AbortSignal) => Promise<void>> = {
  "/shipper": (signal) => import("../overview/ShipperOverview").then(({ shipperOverview }) => readEarly(shipperOverview, signal)),
  "/shipper/loads": (signal) => import("../loads/LoadsPage").then(({ loadLists }) => readEarly(loadLists.shipper, signal)),
  "/shipper/shipments": (signal) => import("../shipments/MyShipmentsPage").then(({ myShipments }) => readEarly(myShipments.shipper, signal)),
  "/shipper/invoices": (signal) => import("../billing/BillingLists").then(({ invoices }) => readEarly(invoices, signal)),
  "/carrier": (signal) => import("../carriers/CarrierProfilePage").then(({ ownProfile }) => readEarly(ownProfile, signal)),
  "/carrier/overview": (signal) => import("../overview/CarrierOverview").then(({ carrierOverview }) => readEarly(carrierOverview, signal)),
  "/carrier/loads": (signal) => import("../loads/LoadsPage").then(({ loadLists }) => readEarly(loadLists.carrier, signal)),
  "/carrier/bids": (signal) => import("../bids/MyBidsPage").then(({ myBids }) => readEarly(myBids, signal)),
  "/carrier/shipments": (signal) => import("../shipments/MyShipmentsPage").then(({ myShipments }) => readEarly(myShipments.carrier, signal)),
  "/carrier/invoices": (signal) => import("../billing/BillingLists").then(({ invoices }) => readEarly(invoices, signal)),
  "/carrier/payout-statements": (signal) => import("../billing/BillingLists").then(({ payouts }) => readEarly(payouts, signal)),
  "/admin/carriers": (signal) => import("../carriers/CarrierReviews").then(({ reviewQueue }) => readEarly(reviewQueue, signal)),
  "/admin/analytics": (signal) => import("../analytics/AnalyticsPage").then(({ analytics }) => readEarly(analytics, signal)),
  "/admin/invoices": (signal) => import("../billing/BillingLists").then(({ invoices }) => readEarly(invoices, signal)),
  "/admin/payout-statements": (signal) => import("../billing/BillingLists").then(({ payouts }) => readEarly(payouts, signal)),
};
