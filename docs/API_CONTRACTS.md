# Fastify API contracts

[Project context](CONTEXT.md) · [Database schema](DATABASE_SCHEMA.md) · [Workflows](WORKFLOW.md)

## Shared HTTP behavior

All paths below are relative to `/api/v1`. JSON successes use `{ "data": value }`. Lists use `{ "data": [...], "meta": { "limit": 20, "offset": 0, "hasMore": false } }`, with `limit` from 1 to 100 (default 20) and nonnegative `offset` (default 0). Use UUID path IDs, JSON numbers for USD cents and UTC ISO 8601 timestamps at millisecond precision. Reject unknown input fields. Actions described as empty accept an omitted body or `{}`. File downloads return bytes directly. CORS exposes the `Date` response header, so the web app can estimate the server's clock.

Errors use `{ "error": { "code": "STALE_OFFER", "message": "The bid has a newer offer.", "requestId": "req-42" } }`. The endpoint bullets list their domain errors. Every applicable route can return `400 VALIDATION_ERROR` for malformed input, `401 UNAUTHENTICATED` for a missing, invalid or expired bearer token, `403 FORBIDDEN` for an ineligible role, `404 NOT_FOUND` for an object missing or outside the caller's read scope, `500 INTERNAL_ERROR` for an unexpected fault, or `503 CONCURRENT_UPDATE` after bounded transaction retries. A readable object can still be forbidden to mutate. Duplicate writes use operation-specific replay rules below.

List results sort newest first by the resource's creation timestamp, then `id` descending. Use `assignedAt` for shipments, `issuedAt` for invoices and `verificationSubmittedAt` (nulls last) for the admin carrier queue. Checkpoints sort by `sequence` ascending. Analytics sorts as described in its section and returns the complete bounded-period result without list pagination.

**GET `/health`** is public infrastructure at `/api/v1/health` and takes no parameters. It returns `200 {data: {status: "ok"}}` when PostgreSQL responds and the standard `503 SERVICE_UNAVAILABLE` error envelope otherwise. The legacy root `/health` path serves the same response.

### Response objects

The following names specify response fields. Fields named in the schema share its type and nullability. IDs derived from relations and fields calculated for display are called out explicitly.

- `User` contains `id`, `email`, `displayName`, `role`, `createdAt`. `Auth` contains `user` and `accessToken`. `Insurance` contains `id`, `mimeType`, `sizeBytes`, `uploadedAt`. `CarrierProfile` contains `id`, `userId`, `motorCarrierLicense`, `safetyRating`, `verificationStatus`, `verificationRevision`, `verificationSubmittedAt`, `reviewedByUserId`, `reviewedAt`, `reviewNote` and `insurance` (`Insurance` or null).
- `Load` contains `id`, `shipperId`, `status`, `description`, `pickupCity`, `pickupRegion`, `pickupLat`, `pickupLng`, `deliveryCity`, `deliveryRegion`, `deliveryLat`, `deliveryLng`, `pickupReadyAt`, `deliveryBy`, `isSample`, `createdAt`, `updatedAt`.
- `Bid` contains `id`, `loadId`, `carrierProfileId`, `status`, `currentRevision`, `createdAt`, `updatedAt`, `currentOffer` and `carrierDisplayName` (the carrier's `User.displayName`). An `Offer` contains `revision`, `authorUserId`, `amountCents`, `createdAt` and `authorRole` (`SHIPPER` or `CARRIER`, from the author account). A `BidDetail` adds `offers`, sorted by ascending revision. `currentOffer` is always present and also appears in `offers`. A `CarrierBid` adds `agreed` and `load` to a `Bid`. `agreed` is true while the bid is `ACTIVE` and its current offer is the carrier's, at the same amount as the shipper's offer right before it. `load` contains `description`, `pickupCity`, `pickupRegion`, `deliveryCity`, `deliveryRegion` and `pickupReadyAt`.
- `Shipment` contains `id`, `loadId`, `acceptedBidId`, `acceptedRevision`, `carrierProfileId`, `acceptedRateCents`, `status`, `assignedAt`, `pickedUpAt`, `deliveryArrivedAt`, `deliveredAt`, `currentEtaAt`. `ShipmentDetail` adds `load`, `proofOfDelivery` (a `ProofOfDelivery` or null) and `invoiceId` (related invoice ID or null). `Checkpoint` contains `id`, `shipmentId`, `sequence`, `kind`, `actorUserId`, `clientEventId`, `occurredAt`, `recordedAt`, `latitude`, `longitude`. `ProofOfDelivery` contains `id`, `shipmentId`, `mimeType`, `sizeBytes`, `uploadedAt`.
- `Invoice` contains `id`, `shipmentId`, `status`, `currency`, `linehaulCents`, `detentionCents`, `totalCents`, `issuedAt`, `paidAt`. `InvoiceDetail` adds `detentionCharges` (two `DetentionCharge` objects ordered pickup, delivery) and `latestPayment` (a `Payment` or null, always null in the carrier view). `DetentionCharge` contains `stop`, `arrivedAt`, `departedAt`, `freeMinutes`, `hourlyRateCents`, `billableSeconds`, `amountCents`. `Payment` contains `id`, `invoiceId`, `status`, `amountCents`, `currency`, `createdAt`, `checkoutExpiresAt`, `resolvedAt`. `PayoutStatement` contains `id`, `invoiceId`, `paymentId`, `amountCents`, `currency`, `createdAt` and `carrierProfileId` (derived through invoice and shipment).

## 1. Authentication and users

- **POST `/auth/register`** — Public. Body `{email, password, displayName, role}` with `role` `SHIPPER` or `CARRIER`. Trim and lowercase the email, validate email syntax and length up to 254 characters, trim `displayName` to 1–100 characters and require a 12–128 character password as entered. Creates an account and, for carriers, a `DRAFT` profile. Returns `201 Auth`. Errors `409 EMAIL_IN_USE`, `429 RATE_LIMITED`.
- **POST `/auth/login`** — Public. Body `{email, password}` with the same normalization. Returns `200 Auth`. Errors `401 INVALID_CREDENTIALS` (same response for unknown email and wrong password), `429 RATE_LIMITED`.
- **GET `/users/me`** — Any authenticated user. No parameters. Returns `200 User` for the current account.

## 2. Carrier profiles and verification

- **GET `/carriers/me`** — `CARRIER`, own profile. No parameters. Returns `200 CarrierProfile`.
- **PATCH `/carriers/me`** — `CARRIER`, own `DRAFT` or `REJECTED` profile. Partial body `{motorCarrierLicense?, safetyRating?}` with at least one field. Trim and uppercase the license, require 1–40 characters and a valid `SafetyRating`. Returns `200 CarrierProfile`. Errors `409 PROFILE_LOCKED`, `409 LICENSE_IN_USE`.
- **PUT `/carriers/me/insurance`** — `CARRIER`, own `DRAFT` or `REJECTED` profile. Multipart `file`, one PDF, JPEG or PNG up to 10 MiB. Replaces the current certificate. Returns `200 Insurance`. Errors `409 PROFILE_LOCKED`, `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`, `503 FILE_UNAVAILABLE`.
- **GET `/carriers/me/insurance`** — `CARRIER`, own certificate. No parameters. Returns `200` file bytes or `404 NOT_FOUND` if absent. Error `503 FILE_UNAVAILABLE` if the stored file cannot be read.
- **POST `/carriers/me/verification`** — `CARRIER`, own profile. Empty body. Submits a `DRAFT` or `REJECTED` profile for review, increments `verificationRevision` and returns `200 CarrierProfile` in `PENDING`. Errors `409 PROFILE_LOCKED`, `422 VERIFICATION_INCOMPLETE` (license, rating or certificate missing).

## 3. Load management

`LoadInput` contains `description`, `pickupCity`, `pickupRegion`, `pickupLat`, `pickupLng`, `deliveryCity`, `deliveryRegion`, `deliveryLat`, `deliveryLng`, `pickupReadyAt`, `deliveryBy`. Trim the 1–1000 character description and trim and collapse whitespace in 1–100 character city names. Normalize regions to uppercase and require a US state or DC postal abbreviation. Coordinates must be finite and in latitude/longitude range. The ready time must precede the delivery deadline.

- **POST `/loads`** — `SHIPPER`. Body `LoadInput`, all fields required. Creates a `DRAFT` owned by the caller. Returns `201 Load`. Error `422 INVALID_LOAD_SCHEDULE`.
- **GET `/loads`** — `SHIPPER` sees own loads, `APPROVED` `CARRIER` sees `OPEN` loads, `ADMIN` sees all. Query `limit?`, `offset?`, `status?` (`LoadStatus`) filters within that scope. Returns `200` list of `Load`. Error `403 CARRIER_NOT_APPROVED` for an unapproved carrier.
- **GET `/loads/:loadId`** — Owning shipper, `ADMIN`, an approved carrier when `OPEN`, or a carrier with its own bid on the load at any status. Returns `200 Load`.
- **PATCH `/loads/:loadId`** — Owning shipper. Body at least one `LoadInput` field, validated after merging with stored values. Updates a `DRAFT`. Returns `200 Load`. Errors `409 LOAD_NOT_EDITABLE`, `422 INVALID_LOAD_SCHEDULE`.
- **POST `/loads/:loadId/publish`** — Owning shipper. Empty body. Transitions `DRAFT` to `OPEN`. Returns `200 Load`. Errors `409 LOAD_NOT_DRAFT`, `422 INVALID_LOAD_SCHEDULE` if the delivery deadline has passed.
- **POST `/loads/:loadId/cancel`** — Owning shipper. Empty body. Cancels `DRAFT` or `OPEN` and closes active bids. Returns `200 Load`, including a replay on `CANCELLED`. Error `409 LOAD_NOT_CANCELLABLE` if assigned or completed.

## 4. Bidding and negotiation

Offer amounts are integers from `50` to `90000000` cents. Both bid participants can view the history. For shipper actions, the shipper must own the load. For carrier actions, the carrier must own the bid (when it exists), and be approved for creation or countering.

- **POST `/loads/:loadId/bids`** — Approved carrier, `OPEN` load. Body `{amountCents}`. Creates one `ACTIVE` bid for that carrier and offer revision `1`. Returns `201 BidDetail`. Errors `403 CARRIER_NOT_APPROVED`, `409 LOAD_NOT_OPEN`, `409 BID_ALREADY_EXISTS`.
- **GET `/loads/:loadId/bids`** — Owning shipper or `ADMIN`. Query `limit?`, `offset?`, `status?` (`BidStatus`). Returns `200` list of `Bid`.
- **GET `/bids`** — `CARRIER`, own bids across loads. Query `limit?`, `offset?`, `status?` (`BidStatus`), `loadId?`. Returns `200` list of `CarrierBid`.
- **GET `/bids/:bidId`** — Either bid participant or `ADMIN`. Returns `200 BidDetail`.
- **POST `/bids/:bidId/offers`** — Either bid participant. Body `{amountCents, expectedRevision}` with a positive integer revision. Appends one offer by the party opposite the current author and increments `currentRevision`. Returns `200 BidDetail`. Errors `403 CARRIER_NOT_APPROVED`, `409 LOAD_NOT_OPEN`, `409 BID_NOT_ACTIVE`, `409 STALE_OFFER`, `409 OFFER_OUT_OF_TURN`.
- **POST `/bids/:bidId/accept`** — Owning shipper. Body `{expectedRevision}` (positive integer). Accepts the current carrier-authored offer and automatically tenders and assigns the shipment. Returns `200 {load, bid, shipment}` using `Load`, `Bid` and `Shipment`. Repeating the winning bid and revision returns the current representations of those same records, without a new write or event, even after shipment progress. Errors `409 LOAD_NOT_OPEN`, `409 BID_NOT_ACTIVE`, `409 STALE_OFFER`, `409 CARRIER_OFFER_REQUIRED`, `409 CARRIER_NOT_APPROVED` (winning carrier ineligible).

Example `POST /bids/1d56950d-b974-4d55-8c82-56f675f0cd64/offers` sent by the carrier after the shipper's counteroffer.

```json
{ "amountCents": 115000, "expectedRevision": 2 }
```

```json
{
  "data": {
    "id": "1d56950d-b974-4d55-8c82-56f675f0cd64",
    "loadId": "ae7d6060-8d4c-46ec-8b8b-9e143b499aff",
    "carrierProfileId": "108edaad-0f79-4c92-9e8f-2abe2edca15f",
    "carrierDisplayName": "North Ridge Freight",
    "status": "ACTIVE",
    "currentRevision": 3,
    "createdAt": "2026-12-01T10:00:00.000Z",
    "updatedAt": "2026-12-01T10:10:00.000Z",
    "currentOffer": {
      "revision": 3,
      "authorUserId": "cc097323-5921-499a-86c4-6afaebf22abc",
      "authorRole": "CARRIER",
      "amountCents": 115000,
      "createdAt": "2026-12-01T10:10:00.000Z"
    },
    "offers": [
      { "revision": 1, "authorUserId": "cc097323-5921-499a-86c4-6afaebf22abc", "authorRole": "CARRIER", "amountCents": 120000, "createdAt": "2026-12-01T10:00:00.000Z" },
      { "revision": 2, "authorUserId": "52462e94-4b52-461b-9b05-da76dddc9506", "authorRole": "SHIPPER", "amountCents": 110000, "createdAt": "2026-12-01T10:05:00.000Z" },
      { "revision": 3, "authorUserId": "cc097323-5921-499a-86c4-6afaebf22abc", "authorRole": "CARRIER", "amountCents": 115000, "createdAt": "2026-12-01T10:10:00.000Z" }
    ]
  }
}
```

The shipper accepts this offer with `POST /bids/1d56950d-b974-4d55-8c82-56f675f0cd64/accept`.

```json
{ "expectedRevision": 3 }
```

```json
{
  "data": {
    "load": {
      "id": "ae7d6060-8d4c-46ec-8b8b-9e143b499aff",
      "shipperId": "52462e94-4b52-461b-9b05-da76dddc9506",
      "status": "ASSIGNED",
      "description": "Palletized paper goods",
      "pickupCity": "Columbus",
      "pickupRegion": "IN",
      "pickupLat": 39.2014,
      "pickupLng": -85.9214,
      "deliveryCity": "Camden",
      "deliveryRegion": "IN",
      "deliveryLat": 40.6400,
      "deliveryLng": -86.1581,
      "pickupReadyAt": "2026-12-01T10:30:00.000Z",
      "deliveryBy": "2026-12-01T16:00:00.000Z",
      "isSample": false,
      "createdAt": "2026-12-01T09:50:00.000Z",
      "updatedAt": "2026-12-01T10:15:00.000Z"
    },
    "bid": {
      "id": "1d56950d-b974-4d55-8c82-56f675f0cd64",
      "loadId": "ae7d6060-8d4c-46ec-8b8b-9e143b499aff",
      "carrierProfileId": "108edaad-0f79-4c92-9e8f-2abe2edca15f",
      "carrierDisplayName": "North Ridge Freight",
      "status": "ACCEPTED",
      "currentRevision": 3,
      "createdAt": "2026-12-01T10:00:00.000Z",
      "updatedAt": "2026-12-01T10:15:00.000Z",
      "currentOffer": {
        "revision": 3,
        "authorUserId": "cc097323-5921-499a-86c4-6afaebf22abc",
        "authorRole": "CARRIER",
        "amountCents": 115000,
        "createdAt": "2026-12-01T10:10:00.000Z"
      }
    },
    "shipment": {
      "id": "bd01bac4-f967-4336-ac1e-aff692bbaff0",
      "loadId": "ae7d6060-8d4c-46ec-8b8b-9e143b499aff",
      "acceptedBidId": "1d56950d-b974-4d55-8c82-56f675f0cd64",
      "acceptedRevision": 3,
      "carrierProfileId": "108edaad-0f79-4c92-9e8f-2abe2edca15f",
      "acceptedRateCents": 115000,
      "status": "ASSIGNED",
      "assignedAt": "2026-12-01T10:15:00.000Z",
      "pickedUpAt": null,
      "deliveryArrivedAt": null,
      "deliveredAt": null,
      "currentEtaAt": null
    }
  }
}
```

## 5. Shipment management

- **GET `/shipments`** — `SHIPPER` sees shipments on its loads, `CARRIER` sees shipments assigned to it, `ADMIN` sees all. Query `limit?`, `offset?`, `status?` (`ShipmentStatus`), `loadId?` (UUID, filters within the caller's shipment scope). Returns `200` list of `Shipment`.
- **GET `/shipments/:shipmentId`** — Same scope as list. Returns `200 ShipmentDetail`. Shipment creation is part of bid acceptance. Status writes use the tracking and POD endpoints below.

## 6. Tracking and POD

Pickup detention starts at the later of `PICKUP_ARRIVAL.occurredAt` and `Load.pickupReadyAt`. The invoice retains the recorded arrival as pickup `DetentionCharge.arrivedAt`.

- **GET `/shipments/:shipmentId/checkpoints`** — Shipments read scope as above. Query `limit?`, `offset?`. Returns `200` list of `Checkpoint`.
- **POST `/shipments/:shipmentId/checkpoints`** — Assigned carrier. Body `{clientEventId, kind, occurredAt, latitude?, longitude?}`. Require UUID `clientEventId`. Client kinds are `PICKUP_ARRIVAL`, `PICKED_UP`, `GPS` and `DELIVERY_ARRIVAL`. Coordinates are required for `GPS` and forbidden for other kinds. `occurredAt` must be at or after the last checkpoint and at or before server time. Returns `201 {shipment, checkpoint}`. Reusing the same key with the same normalized fields returns `200` with the original checkpoint and current shipment. Errors `409 EVENT_KEY_REUSED`, `409 INVALID_SHIPMENT_TRANSITION`, `422 INVALID_CHECKPOINT_TIME`.
- **POST `/shipments/:shipmentId/pod`** — Assigned carrier. Multipart `file` (one JPEG or PNG up to 5 MiB) and `clientEventId` (UUID). Requires delivery arrival. Saves POD, completes the shipment and load, and issues the invoice atomically. Returns `201 {shipment, checkpoint, proofOfDelivery, invoice}`. Same key and same file bytes and detected MIME replay the original checkpoint and proof with current shipment and invoice at `200`. Errors `409 EVENT_KEY_REUSED` for a different payload on a used key, `409 POD_ALREADY_EXISTS` for another key on a delivered shipment, `409 INVALID_SHIPMENT_TRANSITION`, `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`, `503 FILE_UNAVAILABLE`.
- **GET `/shipments/:shipmentId/pod/file`** — Shipments read scope. Returns `200` file bytes, `404 NOT_FOUND` before proof exists, or `503 FILE_UNAVAILABLE` for a read failure.

Example `POST /shipments/bd01bac4-f967-4336-ac1e-aff692bbaff0/checkpoints` request and `201` response after pickup.

```json
{
  "clientEventId": "0d45643f-98e8-48e4-8570-56f8eeb66065",
  "kind": "GPS",
  "occurredAt": "2026-12-01T14:00:00.000Z",
  "latitude": 39.7684,
  "longitude": -86.1581
}
```

```json
{
  "data": {
    "shipment": {
      "id": "bd01bac4-f967-4336-ac1e-aff692bbaff0",
      "loadId": "ae7d6060-8d4c-46ec-8b8b-9e143b499aff",
      "acceptedBidId": "1d56950d-b974-4d55-8c82-56f675f0cd64",
      "acceptedRevision": 3,
      "carrierProfileId": "108edaad-0f79-4c92-9e8f-2abe2edca15f",
      "acceptedRateCents": 115000,
      "status": "IN_TRANSIT",
      "assignedAt": "2026-12-01T10:15:00.000Z",
      "pickedUpAt": "2026-12-01T11:00:00.000Z",
      "deliveryArrivedAt": null,
      "deliveredAt": null,
      "currentEtaAt": "2026-12-01T15:30:00.000Z"
    },
    "checkpoint": {
      "id": "4727e5cb-56af-4cb7-aacd-b0354bb0748d",
      "shipmentId": "bd01bac4-f967-4336-ac1e-aff692bbaff0",
      "sequence": 4,
      "kind": "GPS",
      "actorUserId": "cc097323-5921-499a-86c4-6afaebf22abc",
      "clientEventId": "0d45643f-98e8-48e4-8570-56f8eeb66065",
      "occurredAt": "2026-12-01T14:00:00.000Z",
      "recordedAt": "2026-12-01T14:00:05.000Z",
      "latitude": 39.7684,
      "longitude": -86.1581
    }
  }
}
```

## 7. Invoices and settlements

`Invoice`, `InvoiceDetail` and `PayoutStatement` include the display-only string fields `shipperDisplayName`, `carrierDisplayName`, `pickupCity`, `pickupRegion`, `deliveryCity`, `deliveryRegion` and `loadDescription`. Read the names from the shipment's shipper and assigned carrier accounts and the lane fields from the associated load. These fields also appear on the `Invoice` returned by POD completion and replay. Read scopes and payment visibility are unchanged.

- **GET `/invoices`** — Owning shipper, assigned carrier or `ADMIN`. Query `limit?`, `offset?`, `status?` (`InvoiceStatus`). Returns `200` list of `Invoice` scoped to caller.
- **GET `/invoices/:invoiceId`** — Same roles and scope. Returns `200 InvoiceDetail`. Select `latestPayment` by `createdAt`, then `id`, descending. The carrier sees invoice status with `latestPayment: null`.
- **POST `/invoices/:invoiceId/checkout`** — Owning shipper. Empty body. Checks for a paid invoice, then retrieves the pending attempt's stored Stripe test Checkout Session when present. Returns its URL while open and unexpired. A matching session reported as `complete` and `paid` uses the same validation and atomic settlement as the webhook. Returns `409 INVOICE_ALREADY_PAID` after settlement or if the invoice is already paid. A matching session confirmed by Stripe as expired and unpaid can fail a still-pending attempt and allow a replacement on an `ISSUED` invoice. A pending attempt without a stored session ID reuses its Stripe creation key. Returns `200 {payment, checkoutUrl}` with `Payment` and a transient HTTPS Stripe URL. Returns `503 CHECKOUT_UNAVAILABLE` when a usable session cannot be returned. [Stripe payment workflow](WORKFLOW.md#13-stripe-test-payment)
- **POST `/webhooks/stripe`** — Stripe only. Verify `Stripe-Signature` over the raw request bytes. Validate the matched session, payment and invoice, amount, currency and test mode. Settle a paid `checkout.session.completed` atomically and mark a still-pending payment `FAILED` on a matching expired, unpaid `checkout.session.expired`. Respond `200 {data: {received: true}}` for processed, duplicate or unrelated valid deliveries after any required commit. Error `400 INVALID_WEBHOOK` for an invalid signature, invalid mode or correlated session mismatch. Database failures use the shared server errors so Stripe can retry.
- **GET `/payout-statements`** — `CARRIER` sees statements for its own shipments, `ADMIN` sees all. Query `limit?`, `offset?`. Returns `200` list of `PayoutStatement`.
- **GET `/payout-statements/:statementId`** — Same roles and scope. Returns `200 PayoutStatement`.

Example `POST /invoices/:invoiceId/checkout` with `{}` and its response. The Checkout URL is illustrative.

```json
{
  "data": {
    "payment": {
      "id": "bc51e6dd-4e94-4da2-8bf6-cb6491086a41",
      "invoiceId": "2cf85e3f-b42d-4a80-92ed-14ca8f669dd1",
      "status": "PENDING",
      "amountCents": 117500,
      "currency": "USD",
      "createdAt": "2026-12-01T18:30:00.000Z",
      "checkoutExpiresAt": "2026-12-01T20:30:00.000Z",
      "resolvedAt": null
    },
    "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_example"
  }
}
```

## 8. Analytics

These `ADMIN` endpoints require query `from` and `to` (UTC ISO timestamps, `from < to`, maximum 366 days) and accept `source=live|sample` (default `live`). Use the same delivered-shipment cohort for all four, filtering on `deliveredAt` in `[from,to)` and `Load.isSample`. Return `200 {data: {from, to, source, shipmentCount, rows}}`. With zero matches, `shipmentCount` is `0` and `rows` is empty. Error `422 INVALID_DATE_RANGE` for reversed ranges or ranges over 366 days.

- **GET `/analytics/lane-rates`** — Rows `{pickupCity, pickupRegion, deliveryCity, deliveryRegion, shipmentCount, averageRateCents}`. Group by the two case-normalized city and region pairs, return lowercase city labels, and sort lexically by pickup city, pickup region, delivery city, delivery region.
- **GET `/analytics/transit-times`** — Same lane groups and sort. Rows `{pickupCity, pickupRegion, deliveryCity, deliveryRegion, shipmentCount, averageTransitSeconds}`.
- **GET `/analytics/carrier-scorecards`** — Rows `{carrierProfileId, carrierDisplayName, deliveredCount, onTimeCount, onTimePercent, averageTransitSeconds}`. Sort by `deliveredCount` descending, then `carrierProfileId` ascending. Formulas are in the [analytics workflow](WORKFLOW.md#15-analytics-calculation).
- **GET `/analytics/market-context`** — Same city lane groups and sort as lane rates. Rows `{pickupCity, pickupRegion, deliveryCity, deliveryRegion, shipmentCount, fafTruckTons, fafTruckValueUsd, topCommodity}`. Match the directional pickup and delivery states to the bundled FAF6 2022 truck data. The metrics are whole short tons and whole 2022 US dollars, converted from thousands of short tons and millions of dollars. `topCommodity` is the top commodity by tonnage and may be `null`. Preserve reported zeros. All three FAF fields are `null` if the state pair has no record.

## 9. Admin operations

All four routes require `ADMIN`. The all-record lists and detail reads above support platform monitoring.

- **GET `/admin/carriers`** — Query `limit?`, `offset?`, `status?` (`VerificationStatus`, default `PENDING`). Returns `200` list of `{carrierProfile, user}` using `CarrierProfile` and `User`.
- **GET `/admin/carriers/:carrierProfileId`** — Returns `200 {carrierProfile, user}`.
- **GET `/admin/carriers/:carrierProfileId/insurance`** — Returns `200` certificate bytes when present, `404 NOT_FOUND` otherwise, or `503 FILE_UNAVAILABLE` for a read failure.
- **POST `/admin/carriers/:carrierProfileId/review`** — Body `{decision, expectedRevision, reviewNote?}`. `decision` is `APPROVED` or `REJECTED`. Pass the positive `verificationRevision` from the submission being reviewed. Trim the note, limit to 500 characters and require a nonempty note for rejection. Returns `200 CarrierProfile`. Errors `409 VERIFICATION_NOT_PENDING` for an already decided submission and `409 STALE_VERIFICATION` for a newer pending revision.

## 10. Shipper overview

- **GET `/overview`** — `SHIPPER`, own records. No parameters. Returns `200 Overview`, which holds everything on the shipper's overview except the live map. The number of database queries is fixed, whatever the number of loads and bids.

`Overview` contains exact totals over all of the shipper's records and short lists:

- `openLoads`, `completedLoads`, `inTransit` (`IN_TRANSIT` shipments), `activeBids` (`ACTIVE` bids on `OPEN` loads), `unpaidInvoices` (`ISSUED` invoices) and `amountToPayCents` (their total).
- `punctuality` contains `arrivals` (`DELIVERED` shipments) and `onTime` (those with `deliveryArrivedAt <= Load.deliveryBy`).
- `nextArrival` is null or contains `shipmentId` and `currentEtaAt` of the `IN_TRANSIT` shipment with the earliest estimate. One without an estimate comes last.
- `attention` contains `offerCount`, `offers` and `invoices`. `offerCount` counts the active bids on open loads whose current offer is the carrier's. `offers` holds the first five of them, agreed ones first, then by newest load and newest bid. Each contains `bidId`, `loadId`, `carrierDisplayName`, `amountCents`, `agreed` (as in `CarrierBid`), `firstBid` (the only active bid on its load, still at revision `1`), `loadDescription`, `pickupCity` and `deliveryCity`. `invoices` holds the newest two unpaid invoices, each with `id`, `totalCents`, `loadDescription`, `pickupCity` and `deliveryCity`.
- `recentLoads` holds the five newest `Load` objects of any status.

## Socket.IO

Use the default namespace and `/socket.io` path on the Fastify port. Accept the configured frontend origin, including on WebSocket upgrades. The client supplies `{token: accessToken}` in handshake `auth`. Verify the token and resolve the account as for REST, then automatically join its private `user:<userId>` room. Reject invalid credentials with `connect_error` and `error.data = {code: "UNAUTHENTICATED", message}`. Disconnect at token expiry and reconnect with a new token after login. [Socket.IO middleware](https://socket.io/docs/v4/middlewares/) · [Socket.IO rooms](https://socket.io/docs/v4/rooms/)

Clients emit `shipment:subscribe` and `shipment:unsubscribe` with `{shipmentId}`. Subscribe authorizes exactly as `GET /shipments/:shipmentId` before joining `shipment:<shipmentId>`. Unsubscribe leaves that room for the requesting socket only. Both acknowledge `{ok: true}` or `{ok: false, error: {code, message}}`, using `VALIDATION_ERROR`, `NOT_FOUND`, `UNAUTHENTICATED` or `INTERNAL_ERROR` where applicable. Clients cannot join arbitrary rooms or publish domain events.

Fastify emits the following after commit. Payload IDs are UUIDs and statuses use database enums. Clients refetch the affected REST resources using those IDs.

- `bid:updated` carries `{loadId, bidId, status, currentRevision}` to the shipper and the carrier on that bid in their user rooms. Runs on bid creation, counteroffers, acceptance and closure (one event per changed bid). No bid event goes to any competing bidder for a bid it does not own.
- `load:assigned` carries `{loadId, shipmentId, bidId, status: "ASSIGNED"}` to the shipper and selected carrier. Competing carriers receive their own `bid:updated` with `CLOSED`.
- `load:availability` carries `{loadId, status}` to every connected carrier that is `APPROVED` at that moment. `status` is `OPEN` when a load is published, and `ASSIGNED` or `CANCELLED` when it stops being open. The payload never holds a price, a bid or the winner. Unapproved carriers, shippers and admins do not receive it. Approval is read from the database for each event, so a carrier that is approved while connected receives the next one without reconnecting. Cancelling a `DRAFT` sends nothing.
- `carrier:verificationChanged` carries `{carrierProfileId, verificationStatus}` to that carrier on submission or decision.
- `shipment:updated` carries `{shipmentId, status, checkpointId, sequence, currentEtaAt}` to the shipment room on checkpoint and POD commits. `load:assigned` announces the initial shipment.
- `invoice:updated` carries `{invoiceId, shipmentId, status}` to shipper and assigned carrier when issued or paid. `payment:updated` carries `{invoiceId, paymentId, status}` to the shipper on attempt reservation, failure or success. `payout:created` carries `{statementId, invoiceId}` to the assigned carrier after successful settlement.

Notifications are in-app socket events for connected clients. On reconnect, rejoin relevant shipment rooms and fetch current state from REST. On first opening a shipment, subscribe before the initial fetch and invalidate the view when a later event arrives. REST is authoritative for missed or out-of-order events. [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)
