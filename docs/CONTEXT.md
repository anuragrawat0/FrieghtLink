# FreightLink project context

[Database schema](DATABASE_SCHEMA.md) · [API contracts](API_CONTRACTS.md) · [Workflows](WORKFLOW.md)

FreightLink is an internship-demo marketplace for shippers and verified carriers. It replaces the phone-and-spreadsheet flow with a posted load, a negotiated rate, a confirmed assignment, a visible shipment timeline and a settlement record. Phase 0 starts from an empty workspace with no package configuration or code to preserve.

## Roles and permissions

- `SHIPPER` manages its own loads, sees and negotiates the bids on those loads, accepts a carrier offer and follows the shipment. It can read and pay its invoices and view their payment status.
- `CARRIER` represents a carrier or fleet operator. It maintains its own verification profile and insurance certificate. An `APPROVED` carrier can browse `OPEN` loads and bid or counter on them. The carrier sees its own bids, tracks shipments assigned to it, uploads POD, and reads the corresponding invoices and payout statements.
- `ADMIN` is provisioned through the demo seed. It reviews carrier submissions, reads platform-wide operational records and views analytics. Admin write access is limited to verification decisions.

## Architecture and stack

Use a single TypeScript npm workspace with a Next.js/React frontend, a Node.js/Fastify modular monolith, PostgreSQL and Prisma ORM 7. Next.js renders the UI and calls Fastify from the browser. Fastify owns all REST endpoints, authentication, business rules, file access and Stripe webhooks. Attach one Socket.IO server to Fastify's underlying HTTP server and port. Leaflet is rendered on the client with interactive OpenStreetMap tiles and visible attribution, using the browser's default cache behavior. PostgreSQL is the source of truth. Stripe Checkout runs in test mode. [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/)

The UI uses Tailwind CSS 4 with design tokens in `apps/web/src/app/globals.css`, shadcn-style controls built on Radix UI (the city combobox uses Base UI), React Day Picker for calendars, Lucide icons and Sonner for toasts. Motion animates controls and status changes. GSAP is used on the landing page only. The design handoff in `design/ui-revamp/` decides how screens look, and `docs/` decides how they behave.

```text
apps/
  web/src/
    app/                    Next.js App Router pages and layouts
    components/ui/          base controls on Radix UI and Base UI
    features/               role-specific screens by domain, with shared pieces in features/ui
    lib/                    REST and Socket.IO clients
  api/
    prisma/                 schema, migrations and seed
    src/
      modules/
        auth/                credentials, tokens and bootstrap of account roles
        users/               account identity and public response projection
        carriers/            carrier profiles, insurance and verification reviews
        loads/               drafts, publishing, marketplace visibility and cancellation
        bids/                offers, counteroffers and tender acceptance transaction
        shipments/           assignment, tracking timeline, ETA and POD
        billing/             detention, invoices, Checkout, webhooks and statements
        analytics/           scoped aggregate reads from PostgreSQL
      plugins/              Fastify setup for Prisma, auth, uploads and Socket.IO
      shared/               money, errors, validation and transaction helpers
docs/                       Phase 0 contracts
compose.yaml                local web, api and db services
```

Keep `routes`, input and response schemas, services and Prisma queries under the owning module. Auth calls the users and carriers services to create an account and its profile. Bids calls the shipments assignment service within the same transaction. Shipments calls billing's invoice issuance service using its transaction. Loads calls bids to close offers on cancellation. Pass the transaction client into those services. Billing owns the Stripe adapter and settlement state. Analytics owns read-only projections. Admin routes live in the module that owns their data, with admin access enforced by the auth plugin and the service. Keep the Prisma schema, shared plugins and API registration under one integrator's ownership. Agents own their assigned modules and coordinate changes to shared contracts with that integrator.

## Core rules and demo assumptions

- Each account has one role and each shipper owns its loads directly. A carrier has one current insurance certificate and one manually reviewed profile. Submitted and approved profiles are read-only. Rejected profiles can be corrected and resubmitted. Carrier eligibility is checked against the current database state.
- A shipper edits `DRAFT` loads and may cancel `DRAFT` or `OPEN` loads. A carrier has one bid per load with revisioned, alternating offers. The shipper accepts the latest carrier-authored offer by revision. Acceptance assigns one shipment and closes other active bids atomically. The shipper and carrier see the resulting assignment immediately after commit when connected.
- Use US pickup and delivery cities and two-letter state or DC codes. The shipper supplies coordinates directly or by dropping pins in Leaflet. The assigned carrier records pickup arrival, pickup departure, GPS checkpoints, delivery arrival and POD. Pickup departure marks `IN_TRANSIT`. POD marks `DELIVERED`. ETA uses straight-line distance at 65 km/h.
- Store integer USD cents. Charge one invoice per shipment at the accepted rate plus detention. The first 120 minutes at each stop are free. Charge $50 per hour, prorated to the second and rounded up to the cent, for at most seven billable days per stop. A verified paid invoice automatically creates one carrier payout statement for the full invoice amount. The statement records an amount for the demo and has no transfer operation.
- Dashboard data comes from delivered shipment records. `source=live` selects application-created records and `source=sample` selects seeded records. The dashboard labels sample results visibly. Analytics is available to admins.

## Contracts and implementation conventions

- Use `PascalCase` for Prisma models and TypeScript types, `camelCase` for fields and JSON, plural kebab-case REST resources and uppercase snake case for enum values and error codes. Use UUID identifiers and UTC ISO 8601 timestamps. Fastify schemas whitelist input and response fields. Return only the DTO fields declared in [API contracts](API_CONTRACTS.md).
- Prefix REST routes with `/api/v1`. Use the documented `data` and `error` envelopes, including a request ID on errors. Translate expected validation, uniqueness and state conflicts into stable error codes. Log structured request IDs and unexpected failures server-side. Redact passwords, tokens, file contents and Stripe secrets. Use parameterized Prisma queries.
- Normalize emails before lookup. Use Node's async `scrypt` with a fresh 16-byte random salt, `N=32768`, `r=8`, `p=3`, `maxmem=64 MiB` and a 64-byte key. Store the salt, parameters and hash together, and compare derived keys in constant time. [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt)
- Issue one-hour HS256 access tokens signed with a random server secret of at least 32 bytes. Include `sub`, `iat`, `exp`, fixed issuer `freightlink-api` and audience `freightlink-web`. REST uses `Authorization: Bearer …`. Store the token in the tab's `sessionStorage` so it survives a same-tab Checkout return. Require login after expiry. Logout clears the token and disconnects the socket. Resolve the current account by `sub`, enforce ownership at the service boundary and rate-limit register and login to 10 requests per minute per IP per route.
- Socket.IO authenticates the same token in the handshake and disconnects at expiry. Use private user rooms for bid, tender, verification and billing notifications, and authorized shipment rooms for tracking updates. Keep writes on REST. Emit after successful commits. Refresh REST views on reconnect and on relevant socket events. Users who were offline see the current state on reload. [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)
- Store uploads beneath `UPLOAD_DIR` on a private Docker volume. Insurance accepts PDF, JPEG and PNG up to 10 MiB. POD accepts JPEG and PNG up to 5 MiB. Validate file signatures and size, accept one file per request, and use generated storage keys. Stage and move the validated file on the same volume before the database write transaction. On failed writes, check the file's database references before removal. After successful insurance replacement, remove the prior file when it is unreferenced. An offline cleanup can remove stale unreferenced files after a crash while the API is stopped. Stream files through authorized endpoints with their stored MIME type, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
- Use Stripe-hosted card Checkout. Fastify determines amount and currency, verifies signatures on the raw webhook body and reconciles against the matching test-mode Checkout Session. Browser redirects only take the shipper back to the invoice screen. Payment and payout state changes use the same database transaction. [Stripe Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment?ui=full-page) · [Stripe webhook signature guidance](https://docs.stripe.com/webhooks/signature)

## Development setup for Phase 1

Use Node.js 24 in the API and frontend containers. Compose runs `web` at `localhost:3000`, `api` at `localhost:3001` and `db` as PostgreSQL on the Compose network. The browser uses `NEXT_PUBLIC_API_ORIGIN=http://localhost:3001` and Fastify allows the configured `WEB_ORIGIN` for REST and Socket.IO. The API connects to `db` through `DATABASE_URL`. Use the `postgres_data` and `uploads_data` named volumes. Wait for the database to be healthy, apply Prisma migrations and run the idempotent development seed before using demo accounts. [Node.js release schedule](https://nodejs.org/en/about/previous-releases)

The seed provisions an admin from `DEMO_ADMIN_EMAIL` and `DEMO_ADMIN_PASSWORD` and can add a clearly marked sample analytics data set. Create the admin when missing and fail if the email is already registered to another role. Keep `DATABASE_URL`, `JWT_SECRET`, `UPLOAD_DIR`, `WEB_ORIGIN`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in API configuration. Enable Checkout with test credentials and forward events locally to `/api/v1/webhooks/stripe`. Without Stripe configuration, other milestones remain usable and Checkout returns `503 CHECKOUT_UNAVAILABLE`. Commit example values only. [Stripe CLI webhook forwarding](https://docs.stripe.com/stripe-cli/use-cli#forward-events-to-your-local-webhook-endpoint)

## How to add a module

- Place a Fastify plugin in `apps/api/src/modules/<module>/`. Register it from `apps/api/src/modules/index.ts` with the integrator. Its declared route paths are relative to `/api/v1`. Add JSON Schemas for input and responses.
- Use `app.prisma` for the module's database queries and call other modules through their exported services. Use `withSerializableTransaction(app.prisma, async (tx) => …)` from `src/shared/transactions.ts` for dependent writes. For retryable transaction conflicts, retry up to four times with exponential backoff and full jitter. Re-read required state in the callback on every retry. Perform network and file I/O outside it.
- Use `app.authenticate` to attach the current user and `app.authorize(…roles)` after it for role checks. Check ownership in the service. Issue tokens with `app.auth.signAccessToken`. Apply the shared `authRateLimit` as route config for login and registration. Use `AppError` with documented codes and map operation-specific conflicts in the owning service.
- Emit domain events from the REST path after the transaction commits using `app.emitToUser(userId, event, payload)` and `app.emitToShipment(shipmentId, event, payload)`. Reuse the shipment read-access service for the same room and REST access scope.
- Use `app.uploads.save(kind, part.file)` for multipart uploads and fully consume the parts to validate field counts even when the file comes first. Store the metadata through the owning module. Authorize reference lookups before calling `app.uploads.open(storageKey)` and check references before calling `remove`. Opt the Stripe webhook into `preParsing: captureRawBody` from `src/shared/raw-body.ts` to access `request.rawBody` as a `Buffer`.
- Put tests in `apps/api/test/<module>/` with `.unit.test.ts` or `.integration.test.ts` suffixes. Run `npm test` for unit tests and `npm run test:db` for database tests using `TEST_DATABASE_URL`. Set up the isolated Docker database as described in the [README](../README.md#run-tests).
- Place UI under `apps/web/src/features/<feature>/`. Use `apps/web/src/lib` for HTTP calls, session tokens and Socket.IO. Rejoin shipment rooms and refetch current state after reconnect.
- All data fetching goes through `useRequestScope`; never create AbortControllers in components.

## Integrator-owned files

Coordinate edits to shared files with the designated integrator.

- Root `package.json`, `package-lock.json`, workspace manifests, root and workspace TypeScript configuration, `compose.yaml`, `compose.test.yaml`, `Dockerfile` and `.env.example`.
- `apps/api/prisma/**` and `apps/api/prisma.config.ts`.
- `apps/api/src/app.ts`, `apps/api/src/index.ts`, `apps/api/src/config.ts` and `apps/api/src/modules/index.ts`.
- `apps/api/src/plugins/**`, `apps/api/src/shared/**`, shared Vitest configuration and test setup, `apps/web/src/lib/**`, and `docs/**`.

Module agents own the services, route plugin, schemas and database queries under their assigned `apps/api/src/modules/<module>/`, the matching UI under `apps/web/src/features/<feature>/`, and their assigned test files. Ask the integrator to wire in new routes and coordinate changes to shared contracts.

## Scope and instructions for coding agents

- Implement the six milestones using the contracts in this directory. Use the [schema](DATABASE_SCHEMA.md) for persisted fields and constraints, [API contracts](API_CONTRACTS.md) for external behavior and [workflows](WORKFLOW.md) for transitions. Update related contract sections together when a change is needed.
- Use Next.js for UI only. Keep the single Fastify service and PostgreSQL database. Excluded from the demo are GPS devices, government or paid verification integrations, real payouts and bank transfers, auctions beyond bilateral offers, predictive ETA, fleet operations beyond a carrier account, enterprise tenancy, microservices, Kubernetes, cloud file storage and separate analytics infrastructure. Post-assignment cancellation, refunds and tax or commission calculations are outside the demo scope.
- Implement assigned modules behind their usual REST entry points. Keep state transitions in services and share one transaction across dependent writes. Locate side effects after commit and keep retry behavior consistent with the workflow. Verify the happy path, authorization boundaries and the documented concurrency and replay cases for the milestone you touch.
