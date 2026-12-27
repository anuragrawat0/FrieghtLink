# FreightLink workflows

[Project context](CONTEXT.md) · [Database schema](DATABASE_SCHEMA.md) · [API contracts](API_CONTRACTS.md)

## State transitions

- **Verification** `DRAFT → PENDING → APPROVED` or `DRAFT → PENDING → REJECTED → PENDING`. `APPROVED` is terminal. Only `DRAFT` and `REJECTED` profiles are editable.
- **Load** `DRAFT → OPEN → ASSIGNED → COMPLETED`. A `DRAFT` or `OPEN` load can move to `CANCELLED`. Completion and cancellation are terminal.
- **Bid** `ACTIVE → ACCEPTED` for the winner or `ACTIVE → CLOSED` on loss or load cancellation. Both outcomes are terminal. Counteroffers increment the revision while the bid remains `ACTIVE`.
- **Shipment** `ASSIGNED → IN_TRANSIT → DELIVERED`. Pickup arrival leaves the shipment `ASSIGNED`. GPS and delivery arrival leave it `IN_TRANSIT`. POD marks it `DELIVERED`.
- **Invoice** `ISSUED → PAID` on verified Stripe success. **Payment attempt** `PENDING → SUCCEEDED` or `PENDING → FAILED`. Attempt outcomes are terminal. An `ISSUED` invoice can start a new attempt after failure. A payout statement is created once and remains a record of that settlement.

For operations that share a commit, emit events only once the transaction succeeds. Failed validations and idempotent replays have no new events. All resource access follows the API's role and ownership rules.

## 1. Registration and authentication

- **Initiator and preconditions.** A visitor supplies an email, display name, password and `SHIPPER` or `CARRIER` role. The demo seed provisions admin users.
- **Steps and writes.** On `/auth/register`, validate and normalize inputs, hash the password with a per-user random salt, then insert `User` and the carrier's `DRAFT` profile (if applicable) in a single transaction. Registration and `/auth/login` return an access token. Login verifies the salted hash. The browser calls `/users/me` with the token and uses it for the Socket.IO handshake.
- **Outcome and failures.** The account is authenticated and has its fixed role. No domain event is emitted. Duplicate emails, wrong credentials, invalid roles and rate limits use their contract errors. The frontend clears the token on logout or expiry and closes its socket.

## 2. Carrier onboarding and verification

- **Initiator and preconditions.** A carrier with a `DRAFT` or `REJECTED` profile enters its license and safety rating and uploads its current insurance certificate. An admin can review a `PENDING` submission.
- **Steps and writes.** Update `CarrierProfile` and replace the current `CarrierDocument` only while editable. Validate all fields and the managed file on `/carriers/me/verification`. In one transaction recheck the profile and certificate reference, set `PENDING`, increment `verificationRevision`, set `verificationSubmittedAt` to server time, and clear `reviewedByUserId`, `reviewedAt` and `reviewNote`. The admin opens the pending queue, reviews the file and profile manually, and posts a decision with the revision reviewed. Update verification status, reviewer, review time and optional note together.
- **Outcome and failures.** Emit `carrier:verificationChanged` to the carrier on submission and decision. `APPROVED` enables browsing and bidding immediately using the current database status. `REJECTED` requires a note and unlocks correction. Missing documents, duplicate licenses, invalid files and concurrent edits or reviews produce the documented errors. A review must still see `PENDING` and the same revision at commit.

## 3. Shipper posting a load

- **Initiator and preconditions.** An authenticated shipper supplies a description, US pickup and delivery cities, regions, coordinates, ready time and delivery deadline.
- **Steps and writes.** Create the `Load` under the shipper in `DRAFT`. The shipper may edit the draft. Publish by checking that the ready time precedes the delivery deadline and the deadline is in the future, then move the load to `OPEN`. Published route and schedule fields are fixed. The shipper can cancel a `DRAFT` or `OPEN` load. Cancellation sets `CANCELLED` and changes active bids to `CLOSED` in one transaction.
- **Outcome and failures.** The load appears in the available list when `OPEN`. Create and edit have no socket events. Publishing emits `load:availability` with `OPEN` to approved carriers. Cancellation emits `bid:updated` for each closed bid and, if the load was `OPEN`, `load:availability` with `CANCELLED`. Open loads, the carrier overview and the carrier's load page refetch on it. Invalid schedule, concurrent changes and forbidden edits use the API errors. `deliveryBy` is the on-time target. An open load stays available until assigned or cancelled, even if its target passes.

## 4. Carrier viewing a load and placing a bid

- **Initiator and preconditions.** An `APPROVED` carrier can browse `OPEN` loads. It may have one bid per load.
- **Steps and writes.** The carrier posts an amount in USD cents to `/loads/:loadId/bids`. Recheck approval, `OPEN` status and bid uniqueness in the write transaction. Insert an `ACTIVE` `Bid` with `currentRevision = 1` and its carrier-authored `BidOffer` revision `1`.
- **Outcome and failures.** Emit `bid:updated` to the carrier and shipper. The shipper's list shows the current offer for each carrier, and each carrier reads its own bid. The carrier's own list carries a short summary of each load, so it needs no further reads. The request fails for ineligibility, an unavailable load, an invalid amount or a duplicate bid. On duplicate, the carrier can fetch its existing bid using `GET /bids?loadId=…`.

## 5. Bid negotiation and counteroffers

- **Initiator and preconditions.** Either bid participant may counter while the load is `OPEN` and the bid is `ACTIVE`, if the current offer was authored by the other participant. The carrier must be `APPROVED`.
- **Steps and writes.** Fetch the current revision and post `{amountCents, expectedRevision}`. Check ownership, turn and revision, insert the next immutable `BidOffer`, and increment `Bid.currentRevision` in one transaction. A carrier agreeing to a shipper counter can post the same amount as its next offer. The bid then counts as agreed until the next offer. The API decides this in one place, for the carrier's own bids and the shipper overview.
- **Outcome and failures.** The bid stays `ACTIVE`. Emit `bid:updated` only to the participants. A stale revision requires refetching, an out-of-turn offer is rejected, and closed or accepted bids cannot gain new offers.

## 6. Shipper accepting a bid

- **Initiator and preconditions.** The owning shipper chooses an `ACTIVE` bid on an `OPEN` load. The selected revision must still be current and authored by its `APPROVED` carrier.
- **Steps and writes.** On `/bids/:bidId/accept`, verify the authenticated owner and look for a previous acceptance of this exact bid and revision before checking open state. Otherwise validate eligibility, current revision and author inside the same transaction that performs step 7. An API success includes the load, accepted bid and shipment.
- **Outcome and failures.** A stale revision, a shipper-authored offer, an ineligible carrier or a different successful acceptance returns a conflict. Retrying the same winning bid and revision returns current records with no duplicate side effects. Notifications come from the tender operation after commit.

## 7. Automated tender acceptance and shipment assignment

- **Initiator and preconditions.** The API runs this as part of the shipper's validated acceptance. No second user action is required.
- **Steps and writes.** In the acceptance transaction, set the winning bid to `ACCEPTED`, close all other `ACTIVE` bids on the load, move `Load` to `ASSIGNED`, and create `Shipment` in `ASSIGNED` with the winning carrier, revision and rate. Insert its sequence `1` checkpoint with kind `ASSIGNED`, time equal to `Shipment.assignedAt` and null `actorUserId` and `clientEventId`. Commit as one unit.
- **Outcome and failures.** Emit `bid:updated` for each changed bid and `load:assigned` to the winning carrier and shipper. Approved carriers receive `load:availability` with `ASSIGNED`, which does not name the winner or the price. Concurrent acceptances, cancellations, bid creation and counters recheck committed state on transaction retry. Constraints enforce one accepted bid and one shipment per load.

```mermaid
sequenceDiagram
    actor Shipper
    participant API as Fastify
    participant DB as PostgreSQL
    actor Carrier
    Shipper->>API: Accept bid with expectedRevision
    API->>DB: Validate and commit tender, shipment and checkpoint
    DB-->>API: Committed records
    API-->>Shipper: 200 with load, bid and shipment
    API-->>Shipper: Socket.IO load:assigned and bid:updated
    API-->>Carrier: Socket.IO load:assigned and bid:updated
    Note over API,Carrier: Other bidders receive their own bid closure
    Note over API,Carrier: Approved carriers receive load:availability
```

## 8. Shipment pickup and tracking checkpoints

- **Initiator and preconditions.** The assigned carrier records manual checkpoints or generates simulated GPS events through the same API. The shipper, assigned carrier and admin can read the timeline.
- **Steps and writes.** Append checkpoints starting after `ASSIGNED`, strictly increasing `sequence` and accepting nondecreasing `occurredAt` up to server time. `PICKUP_ARRIVAL` is required before `PICKED_UP`. `PICKED_UP` records pickup departure in `pickedUpAt` and moves the shipment to `IN_TRANSIT`. Accept zero or more `GPS` events during transit, then record `DELIVERY_ARRIVAL` in `deliveryArrivedAt`. Close GPS recording at delivery arrival. Checkpoint insertion, shipment projection and ETA updates commit together.
- **Outcome and failures.** Emit `shipment:updated` for each commit. Show the route pins, recorded GPS points and the latest position in Leaflet. Reject unauthorized writes, invalid coordinates or time, duplicate milestones and entries out of order. Look up the client key before validating a new transition so an exact retry returns the original event even after the shipment has advanced. A different payload on the same key is a conflict.

```mermaid
flowchart LR
    A[ASSIGNED] --> B[PICKUP_ARRIVAL]
    B --> C[PICKED_UP]
    C --> D[GPS]
    D --> D
    C --> E[DELIVERY_ARRIVAL]
    D --> E
    E --> F[DELIVERED via POD]
```

## 9. ETA updates

- **Initiator and preconditions.** Shipment tracking recalculates ETA when the carrier records pickup departure or valid GPS coordinates in transit.
- **Steps and writes.** Start from the load pickup coordinates at `PICKED_UP`, or the reported position at `GPS`. Compute straight-line distance to delivery using the Haversine formula and Earth radius 6,371 km. Divide by 65 km/h, round travel duration up to a whole minute, and add it to the checkpoint's `occurredAt`. Use `deliveryArrivedAt` at `DELIVERY_ARRIVAL` and clear `currentEtaAt` at `DELIVERED`. Before pickup, `currentEtaAt` is null.
- **Outcome and failures.** Update `Shipment.currentEtaAt` in the checkpoint transaction and include it in `shipment:updated`. The estimate is based on the last checkpoint time and may be stale until another update. Invalid positions or chronology leave the existing estimate intact.

## 10. Proof of delivery

- **Initiator and preconditions.** The assigned carrier uploads a JPEG or PNG after `DELIVERY_ARRIVAL`, while the shipment is `IN_TRANSIT` and no POD exists.
- **Steps and writes.** Validate, hash and stage the file. In the same transaction, insert `ProofOfDelivery`, append the `DELIVERED` checkpoint keyed by `clientEventId` and record the carrier as its actor. Use server time for the checkpoint's `occurredAt`, `Shipment.deliveredAt` and proof `uploadedAt`. Set shipment `DELIVERED`, clear ETA, move the load to `COMPLETED` and run invoice issuance. POD time is the demo's delivery departure time.
- **Outcome and failures.** After commit, emit `shipment:updated` and `invoice:updated`. The shipment participants and admin can download the photo. Invalid files, missing arrival and conflicting replays cause no completion. A matching replay returns the existing proof, checkpoint and invoice. Check database references before removing a staged file after a failed or duplicate request.

## 11. Invoice generation

- **Initiator and preconditions.** Billing runs during the POD completion transaction, with a fixed accepted rate and both arrival/departure pairs available.
- **Steps and writes.** Calculate the two detention snapshots using step 12. Set `linehaulCents` to `Shipment.acceptedRateCents`, sum both charges into `detentionCents`, and set `totalCents` to the sum of linehaul and detention. Insert one `ISSUED` `Invoice` in USD and its two `DetentionCharge` records. Derive the shipper and carrier from the shipment and load.
- **Outcome and failures.** Emit `invoice:updated` after the POD commit. The shipper can now start Checkout. A write failure rolls back delivery completion and invoice issuance together. The shipment's unique invoice constraint and POD replay rules prevent duplicate issuance.

## 12. Detention fee calculation

- **Initiator and preconditions.** Billing calculates charges when issuing the invoice, using recorded stop timestamps from the same shipment.
- **Steps and writes.** Take pickup dwell from the later of `PICKUP_ARRIVAL.occurredAt` and `Load.pickupReadyAt` through `PICKED_UP`. If pickup departure is before the ready time, pickup dwell is zero. Take delivery dwell from `DELIVERY_ARRIVAL` through `DELIVERED`. For each, floor the elapsed duration to whole seconds. Compute `billableSeconds = min(604800, max(0, elapsedSeconds - 7200))`. Compute `amountCents = ceil(billableSeconds × 5000 / 3600)` using integer arithmetic. Store the recorded `arrivedAt` and `departedAt`, `freeMinutes = 120` and `hourlyRateCents = 5000`, plus the calculated seconds and amount. A 150-minute dwell costs 2,500 cents and a 90-minute dwell costs zero.
- **Outcome and failures.** Both snapshots are written even for zero charges. The invoice is the single source for totals. Missing or reversed timestamps indicate a workflow violation and block issuance. There is no separate detention event.

In the API example, pickup arrival at 10:30 UTC and departure at 11:00 incur zero detention. Delivery arrival at 15:45 and POD at 18:15 add 2,500 cents to the accepted 115,000-cent rate. Checkout charges the resulting invoice total of 117,500 cents.

## 13. Stripe test payment

1. Confirm the shipper owns the invoice and return `409 INVOICE_ALREADY_PAID` if the invoice is `PAID`.
2. Find the invoice's pending payment, if any. If it has no stored session ID, reuse the same reservation for session creation with the same idempotency key and parameters while `now <= checkoutExpiresAt`. Once `now > checkoutExpiresAt`, re-read the invoice and payment inside a Serializable transaction. If the invoice is still `ISSUED` and the payment is still `PENDING`, past expiry, and without a stored session ID, mark it `FAILED` with `resolvedAt` and reserve a new attempt in that transaction as in step 6.
3. If the payment has a stored session ID, retrieve that session from Stripe outside the transaction. Validate its ID, amount (`amount_total`), USD currency, test mode, `mode=payment`, and matching payment and invoice references. [Retrieve a Stripe Checkout Session](https://docs.stripe.com/api/checkout/sessions/retrieve)
4. For an open, unexpired session with a URL, return that URL after rechecking that its attempt is still pending and the invoice is still `ISSUED`. If Stripe reports the stored session as `complete` and `paid`, apply the same session validation and atomic settlement as in step 9, including the PaymentIntent ID check. Return `409 INVOICE_ALREADY_PAID` after settlement commits or if the webhook already settled the invoice. A matching webhook delivered later is acknowledged without repeating writes or events.
5. If Stripe reports the matching session as `expired` and `unpaid`, re-read the invoice, payment, and session ID inside a Serializable transaction. Mark it `FAILED` with `resolvedAt` only if that same payment is still `PENDING` on the `ISSUED` invoice. If a concurrent webhook paid the invoice, return `409 INVOICE_ALREADY_PAID`. For other unusable or uncertain provider states, keep the pending attempt and return `503 CHECKOUT_UNAVAILABLE`.
6. In that transaction, or in a new transaction when no pending attempt exists, reserve one `PENDING` payment for the `ISSUED` invoice. Reuse any attempt a concurrent request already reserved. Snapshot amount and currency and set `checkoutExpiresAt` to `createdAt` rounded down to the whole second plus two hours. The partial unique index allows one pending or succeeded payment per invoice. Emit `payment:updated` for committed failure and reservation changes.
7. Create a Stripe-hosted, test-mode card Checkout Session for the invoice total in `usd`, with `expires_at` set to `checkoutExpiresAt`. Disable adaptive pricing, automatic tax and promotion codes. Set `client_reference_id` to the payment ID and metadata to `{integration: "freightlink", paymentId, invoiceId}`. Save the session ID if absent or already equal. The return page reads status from the API. On `?checkout=success`, if the invoice is still issued with a pending payment, the page calls Checkout once to check for settlement and then refreshes invoice status. A cancel redirect leaves payment state unchanged. [Stripe Checkout Session parameters](https://docs.stripe.com/api/checkout/sessions/create)
8. Use `checkout:<paymentId>` with the same Stripe creation parameters on every retry of that reservation. Keep provider calls outside the transaction. Re-read invoice and payment state when saving the ID so a webhook that already settled the attempt takes precedence. [Stripe API idempotency](https://docs.stripe.com/api/idempotent_requests)
9. Verify `Stripe-Signature` on the original bytes before processing Stripe events. Validate the test-mode session, mode, invoice and payment references, amount, currency and any stored session ID. A matching webhook can bind a missing session ID. In one transaction, a completed, paid session with a PaymentIntent ID changes `Payment` to `SUCCEEDED` with `resolvedAt`, changes `Invoice` to `PAID` with `paidAt` and creates the payout statement. A matching expired, unpaid webhook may resolve only a still-pending payment as `FAILED` with `resolvedAt`. Recheck status inside either transaction. Acknowledge matching duplicate deliveries after commit without repeating writes or events. On success emit `payment:updated`, `invoice:updated` and `payout:created`. On expiry emit `payment:updated`. [Stripe Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment?ui=full-page) · [Stripe webhook signature guidance](https://docs.stripe.com/webhooks/signature)

   For a verified success on an already `FAILED` payment, acknowledge the webhook and log a warning with the payment, invoice and session IDs after commit. The failed attempt remains terminal.

## 14. Carrier payout statement generation

- **Initiator and preconditions.** Billing runs this within verified payment success, after setting the paid state in that transaction.
- **Steps and writes.** Insert one `CarrierPayoutStatement` linked to the invoice and its successful payment, in USD for the full invoice total. Resolve ownership from the invoice's assigned shipment.
- **Outcome and failures.** The carrier sees the statement in its payout list and receives `payout:created` after commit. Admins can read it. A failure rolls back the payment and invoice update so webhook retry can settle the records together. The unique invoice and payment references prevent duplicate statements. This is an internal record without fund transfer.

## 15. Analytics calculation

- **Initiator and preconditions.** An admin selects a date range and a source. The dashboard labels the sample source and displays the included shipment count.
- **Steps and writes.** Read the same `DELIVERED` shipment cohort for all reports using `Shipment.deliveredAt` in the requested half-open range and `Load.isSample` for source. Query PostgreSQL on demand. Group lanes by the lowercase pickup and delivery cities and uppercase regions. Lane rate is the average accepted rate, rounded to the nearest cent. Transit time is `deliveryArrivedAt - pickedUpAt`, averaged and rounded to the nearest second. Scorecards group by `carrierProfileId` and count deliveries and on-time arrivals (`deliveryArrivedAt <= Load.deliveryBy`). Compute `onTimePercent = 100 × onTimeCount / deliveredCount`, rounded to one decimal, and the same average transit time per carrier. Round halves up.
- **Outcome and failures.** Return sorted aggregate rows and the matching shipment count without writes or socket events. A valid empty cohort returns zero and an empty list. Invalid ranges return the contract error. Seed sample loads with `isSample = true` and coherent winning bids, checkpoints, placeholder POD photos and issued invoices. Regular application-created loads default to `false`.
- **Market context.** Add FAF6 2022 truck tonnage, value and top commodity to each city lane by matching its directional state pair. Display the tonnage and commodity beside the lane rate with the dataset attribution.
- **Refresh.** While Analytics is open, reload the selected reports every 30 seconds to pick up committed deliveries and invoice payments.
- **Sample lanes.** Use positive-tonnage interstate FAF pairs with cities at both ends in the city picker. Use the six highest-tonnage pairs, with one shipment in each pair and the remaining sample shipments allocated by FAF tonnage. Existing sample batches are preserved on rerun.

## 16. Shipper overview

- **Initiator and preconditions.** A shipper opens the overview. It covers only the shipper's own records.
- **Steps and writes.** `GET /overview` asks the loads, bids, shipments and billing services for their parts and returns them in one response. Each part runs a fixed number of queries. The live map reads its one shipment separately.
- **Outcome and failures.** Nothing is written and no event is emitted. The screen shows agreed offers first, then invoices, then the other offers. It refetches on `bid:updated`, `load:assigned`, `invoice:updated`, `payment:updated` and updates of the shipment on the map. Other roles receive `403 FORBIDDEN`.
