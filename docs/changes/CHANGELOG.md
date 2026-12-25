# Contract changelog

Every change to `docs/` made after Phase 0 (the original architecture), newest last. Each entry was approved by the project owner before the docs were edited. Earlier entries are never edited or deleted.

| ID | Date | Docs and sections | Change | Reason |
|---|---|---|---|---|
| C-01 | 2026-11-22 | WORKFLOW §13, API_CONTRACTS §7 | Simplified Stripe payment: reserve the payment, create the Checkout session, store its ID, verify the webhook signature, settle in one transaction, fail expired sessions. Removed session searches and clock-skew recovery. | Overengineered for a demo |
| C-02 | 2026-11-23 | WORKFLOW §13, API_CONTRACTS §7, DATABASE_SCHEMA billing invariants | When Checkout starts again, retrieve the stored session. Reuse it if open; if Stripe reports it expired and unpaid, mark the payment FAILED and reserve a new one. | Expired webhooks often never arrive in local dev |
| C-03 | 2026-11-23 | API_CONTRACTS shared behaviour | Documented `GET /api/v1/health` (plus a legacy `/health` alias). | Startup and health checks |
| C-04 | 2026-11-23 | CONTEXT "How to add a module", "Integrator-owned files" | Added module guide and list of shared files. | Agent guidance; no behaviour change |
| C-05 | 2026-11-23 | API_CONTRACTS Socket.IO | Added `INTERNAL_ERROR` to subscribe acknowledgement codes. | Unexpected failures needed a code |
| C-06 | 2026-11-23 | CONTEXT "How to add a module" | All frontend data fetching goes through `useRequestScope`; no AbortControllers in components. | Fixed recurring AbortError |
| C-07 | 2026-11-25 | DATABASE_SCHEMA transaction invariants, CONTEXT | Transaction retries: 5 attempts total, exponential backoff with full jitter (20 ms × 2ⁿ, capped at 250 ms), then 503. Was 3 attempts. | False serialization conflicts gave 503s under load |
| C-08 | 2026-11-25 | API_CONTRACTS §5 | Added optional `loadId` filter to `GET /shipments`. | Load page needed its shipment without scanning the list |
| C-09 | 2026-12-01 | WORKFLOW §12, API_CONTRACTS §6 | Pickup detention starts at `max(PICKUP_ARRIVAL.occurredAt, Load.pickupReadyAt)`. | Carriers could inflate detention by arriving early |
| C-10 | 2026-12-01 | WORKFLOW §13 state rules | FAILED stays terminal. A verified success webhook for a FAILED payment is acknowledged, not settled, logged as a warning, and listed in README known limitations. | Stripe won't accept payment on an expired session; logging covers the edge case |
| C-11 | 2026-12-01 | WORKFLOW §13, DATABASE_SCHEMA billing invariants | A PENDING payment with no stored session ID may be marked FAILED once `now > checkoutExpiresAt`, allowing a new attempt. | Otherwise a failed session creation could leave an invoice unpayable forever |
| C-12 | 2026-12-01 | WORKFLOW §13, API_CONTRACTS §7 | Checkout can settle a matching stored session that Stripe reports complete and paid, then return `409 INVOICE_ALREADY_PAID`. The success return checks once if payment is still pending. Checkout and webhooks use the same atomic settlement. | Recover when the paid Checkout webhook is delayed or missed. |
| C-13 | 2026-12-02 | API_CONTRACTS §8, WORKFLOW §15 | Added lane-level FAF6 2022 market context, FAF tonnage weighting for sample lanes, and a 30-second dashboard refresh for deliveries and payments. | Show freight market context and keep analytics current. |
| C-14 | 2026-12-02 | API_CONTRACTS §7 | Added shipper and carrier display names, pickup and delivery city and region, and load description to invoice and payout responses within the existing read scopes. | Make billing records identifiable by party and lane. |
| C-15 | 2026-12-02 | DEMO § Register and submit for verification | Matched the `SATISFACTORY` dropdown label and documented using a fresh MC number for each rehearsal. | Keep the walkthrough aligned with the UI and avoid duplicate MC numbers. |
| C-16 | 2026-12-25 | CONTEXT § Architecture and stack, README § Stack and architecture, DEMO § Post and publish a load | Recorded the UI stack (Tailwind CSS, Radix UI and Base UI controls, Motion, GSAP on the landing page) and the design handoff in `design/ui-revamp/`. Added the **Create a load** step to the walkthrough. | The UI was rebuilt from the design handoff, and creating a load moved to its own page. |
| C-17 | 2026-12-26 | API_CONTRACTS § Shared HTTP behavior | CORS exposes the `Date` response header. The web app estimates the server's clock from it for checkpoint `occurredAt`. The server's time check is unchanged. | A visitor whose clock was fast or slow got `INVALID_CHECKPOINT_TIME`. |
