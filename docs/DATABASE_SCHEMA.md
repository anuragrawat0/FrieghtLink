# Database schema

[Project context](CONTEXT.md) · [API contracts](API_CONTRACTS.md) · [Workflows](WORKFLOW.md)

## Entity ownership and relationships

- `User` owns credentials and one immutable role. A `SHIPPER` owns loads directly through `Load.shipperId`. `displayName` is the shipper's account name. `ADMIN` records carrier review decisions. `CARRIER` has one `CarrierProfile`, which represents a carrier or fleet operator account.
- `CarrierProfile` owns one current `CarrierDocument` (insurance certificate). The profile holds the motor carrier license, safety rating and latest review. The carrier can read its profile and document, and admins can read both for verification.
- `Load` owns its route, schedule and marketplace state. It has many `Bid` records and at most one `Shipment`. Each carrier can have one bid per load. `BidOffer` is an immutable, ordered history of offers from the carrier and shipper. Competing carriers see only their own bids and offers.
- `Shipment` links the load, accepted bid and assigned carrier, and freezes the accepted revision and rate. The shipper, assigned carrier and admins may read it. `TrackingCheckpoint` is the ordered shipment timeline, including status changes and GPS reports. A shipment has at most one `ProofOfDelivery` and one checkpoint per milestone other than `GPS`.
- `Invoice` is issued once per delivered shipment. It owns two `DetentionCharge` snapshots, one per stop, and can have multiple `Payment` attempts. Each `CarrierPayoutStatement` references one paid invoice and its successful payment. The shipper and admins see the latest payment attempt. The assigned carrier can read the invoice, and the carrier and admins can read the payout statement.
- Analytics reads delivered shipments, their loads and carrier profiles. `Load.isSample` identifies seeded sample loads and propagates through their relationships. Registration and load creation never accept this field from clients.

## Prisma schema

The project uses Prisma ORM 7 and PostgreSQL. The schema lives in [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma), with its migrations in [`apps/api/prisma/migrations/`](../apps/api/prisma/migrations/), and is reproduced below. [`apps/api/prisma.config.ts`](../apps/api/prisma.config.ts) reads `DATABASE_URL`. The [Prisma plugin](../apps/api/src/plugins/prisma.ts) creates Prisma Client with its PostgreSQL driver adapter, and the generated client goes to `apps/api/src/generated/prisma/`, which is not committed. Keep Prisma CLI, client and adapter versions aligned. [Prisma PostgreSQL quickstart](https://www.prisma.io/docs/v7/prisma-orm/quickstart/postgresql)

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

enum Role {
  SHIPPER
  CARRIER
  ADMIN
}

enum VerificationStatus {
  DRAFT
  PENDING
  APPROVED
  REJECTED
}

enum SafetyRating {
  SATISFACTORY
  CONDITIONAL
  UNSATISFACTORY
  NOT_RATED
}

enum LoadStatus {
  DRAFT
  OPEN
  ASSIGNED
  COMPLETED
  CANCELLED
}

enum BidStatus {
  ACTIVE
  ACCEPTED
  CLOSED
}

enum ShipmentStatus {
  ASSIGNED
  IN_TRANSIT
  DELIVERED
}

enum CheckpointKind {
  ASSIGNED
  PICKUP_ARRIVAL
  PICKED_UP
  GPS
  DELIVERY_ARRIVAL
  DELIVERED
}

enum StopType {
  PICKUP
  DELIVERY
}

enum InvoiceStatus {
  ISSUED
  PAID
}

enum PaymentStatus {
  PENDING
  SUCCEEDED
  FAILED
}

model User {
  id           String   @id @default(uuid()) @db.Uuid
  email        String   @unique @db.VarChar(254)
  displayName  String   @db.VarChar(100)
  passwordHash String
  role         Role
  createdAt    DateTime @default(now()) @db.Timestamptz(3)

  carrierProfile   CarrierProfile?      @relation("CarrierAccount")
  reviewedCarriers CarrierProfile[]     @relation("CarrierReviewer")
  loads            Load[]
  offers           BidOffer[]
  checkpoints      TrackingCheckpoint[]
}

model CarrierProfile {
  id                      String             @id @default(uuid()) @db.Uuid
  userId                  String             @unique @db.Uuid
  motorCarrierLicense     String?            @unique @db.VarChar(40)
  safetyRating            SafetyRating?
  verificationStatus      VerificationStatus @default(DRAFT)
  verificationRevision    Int                @default(0)
  verificationSubmittedAt DateTime?         @db.Timestamptz(3)
  reviewedByUserId        String?           @db.Uuid
  reviewedAt              DateTime?         @db.Timestamptz(3)
  reviewNote              String?           @db.VarChar(500)

  user        User             @relation("CarrierAccount", fields: [userId], references: [id], onDelete: Restrict)
  reviewedBy  User?            @relation("CarrierReviewer", fields: [reviewedByUserId], references: [id], onDelete: Restrict)
  insurance   CarrierDocument?
  bids        Bid[]
  shipments   Shipment[]

  @@index([verificationStatus, verificationSubmittedAt])
}

model CarrierDocument {
  id               String   @id @default(uuid()) @db.Uuid
  carrierProfileId String   @unique @db.Uuid
  storageKey       String   @unique
  mimeType         String   @db.VarChar(50)
  sizeBytes        Int
  uploadedAt       DateTime @default(now()) @db.Timestamptz(3)

  carrierProfile CarrierProfile @relation(fields: [carrierProfileId], references: [id], onDelete: Restrict)
}

model Load {
  id               String     @id @default(uuid()) @db.Uuid
  shipperId        String     @db.Uuid
  status           LoadStatus @default(DRAFT)
  description      String     @db.VarChar(1000)
  pickupCity       String     @db.VarChar(100)
  pickupRegion     String     @db.Char(2)
  pickupLat        Float      @db.DoublePrecision
  pickupLng        Float      @db.DoublePrecision
  deliveryCity     String     @db.VarChar(100)
  deliveryRegion   String     @db.Char(2)
  deliveryLat      Float      @db.DoublePrecision
  deliveryLng      Float      @db.DoublePrecision
  pickupReadyAt    DateTime   @db.Timestamptz(3)
  deliveryBy       DateTime   @db.Timestamptz(3)
  isSample         Boolean    @default(false)
  createdAt        DateTime   @default(now()) @db.Timestamptz(3)
  updatedAt        DateTime   @updatedAt @db.Timestamptz(3)

  shipper  User      @relation(fields: [shipperId], references: [id], onDelete: Restrict)
  bids     Bid[]
  shipment Shipment?

  @@index([status, createdAt, id])
  @@index([shipperId, createdAt, id])
}

model Bid {
  id               String    @id @default(uuid()) @db.Uuid
  loadId           String    @db.Uuid
  carrierProfileId String    @db.Uuid
  status           BidStatus @default(ACTIVE)
  currentRevision  Int       @default(1)
  createdAt        DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt        DateTime  @updatedAt @db.Timestamptz(3)

  load           Load           @relation(fields: [loadId], references: [id], onDelete: Restrict)
  carrierProfile CarrierProfile @relation(fields: [carrierProfileId], references: [id], onDelete: Restrict)
  offers         BidOffer[]
  shipment       Shipment?

  @@unique([loadId, carrierProfileId])
  @@index([loadId, status])
  @@index([carrierProfileId, createdAt, id])
}

model BidOffer {
  bidId          String   @db.Uuid
  revision       Int
  authorUserId   String   @db.Uuid
  amountCents    Int
  createdAt      DateTime @default(now()) @db.Timestamptz(3)

  bid    Bid  @relation(fields: [bidId], references: [id], onDelete: Restrict)
  author User @relation(fields: [authorUserId], references: [id], onDelete: Restrict)

  @@id([bidId, revision])
}

model Shipment {
  id                 String         @id @default(uuid()) @db.Uuid
  loadId             String         @unique @db.Uuid
  acceptedBidId      String         @unique @db.Uuid
  acceptedRevision   Int
  carrierProfileId   String         @db.Uuid
  acceptedRateCents  Int
  status             ShipmentStatus @default(ASSIGNED)
  assignedAt         DateTime       @default(now()) @db.Timestamptz(3)
  pickedUpAt         DateTime?      @db.Timestamptz(3)
  deliveryArrivedAt  DateTime?      @db.Timestamptz(3)
  deliveredAt        DateTime?      @db.Timestamptz(3)
  currentEtaAt       DateTime?      @db.Timestamptz(3)

  load           Load                 @relation(fields: [loadId], references: [id], onDelete: Restrict)
  acceptedBid    Bid                  @relation(fields: [acceptedBidId], references: [id], onDelete: Restrict)
  carrierProfile CarrierProfile       @relation(fields: [carrierProfileId], references: [id], onDelete: Restrict)
  checkpoints    TrackingCheckpoint[]
  proofOfDelivery ProofOfDelivery?
  invoice        Invoice?

  @@index([carrierProfileId, assignedAt, id])
  @@index([status, deliveredAt])
  @@index([assignedAt, id])
}

model TrackingCheckpoint {
  id             String         @id @default(uuid()) @db.Uuid
  shipmentId     String         @db.Uuid
  sequence       Int
  kind           CheckpointKind
  actorUserId    String?        @db.Uuid
  clientEventId  String?        @db.Uuid
  occurredAt     DateTime       @db.Timestamptz(3)
  recordedAt     DateTime       @default(now()) @db.Timestamptz(3)
  latitude       Float?         @db.DoublePrecision
  longitude      Float?         @db.DoublePrecision

  shipment Shipment @relation(fields: [shipmentId], references: [id], onDelete: Restrict)
  actor    User?    @relation(fields: [actorUserId], references: [id], onDelete: Restrict)

  @@unique([shipmentId, sequence])
  @@unique([shipmentId, clientEventId])
}

model ProofOfDelivery {
  id           String   @id @default(uuid()) @db.Uuid
  shipmentId   String   @unique @db.Uuid
  storageKey   String   @unique
  mimeType     String   @db.VarChar(50)
  sizeBytes    Int
  sha256       String   @db.Char(64)
  uploadedAt   DateTime @default(now()) @db.Timestamptz(3)

  shipment Shipment @relation(fields: [shipmentId], references: [id], onDelete: Restrict)
}

model Invoice {
  id             String        @id @default(uuid()) @db.Uuid
  shipmentId     String        @unique @db.Uuid
  status         InvoiceStatus @default(ISSUED)
  currency       String        @default("USD") @db.Char(3)
  linehaulCents   Int
  detentionCents  Int
  totalCents      Int
  issuedAt        DateTime      @default(now()) @db.Timestamptz(3)
  paidAt          DateTime?     @db.Timestamptz(3)

  shipment  Shipment               @relation(fields: [shipmentId], references: [id], onDelete: Restrict)
  detention DetentionCharge[]
  payments  Payment[]
  payout    CarrierPayoutStatement?

  @@index([issuedAt, id])
}

model DetentionCharge {
  invoiceId        String   @db.Uuid
  stop             StopType
  arrivedAt        DateTime @db.Timestamptz(3)
  departedAt       DateTime @db.Timestamptz(3)
  freeMinutes      Int
  hourlyRateCents  Int
  billableSeconds  Int
  amountCents      Int

  invoice Invoice @relation(fields: [invoiceId], references: [id], onDelete: Restrict)

  @@id([invoiceId, stop])
}

model Payment {
  id                      String        @id @default(uuid()) @db.Uuid
  invoiceId               String        @db.Uuid
  status                  PaymentStatus @default(PENDING)
  amountCents             Int
  currency                String        @default("USD") @db.Char(3)
  createdAt               DateTime      @default(now()) @db.Timestamptz(3)
  checkoutExpiresAt       DateTime      @db.Timestamptz(3)
  stripeCheckoutSessionId String?       @unique
  stripePaymentIntentId   String?       @unique
  resolvedAt              DateTime?     @db.Timestamptz(3)

  invoice Invoice                 @relation(fields: [invoiceId], references: [id], onDelete: Restrict)
  payout  CarrierPayoutStatement?

  @@index([invoiceId, createdAt, id])
}

model CarrierPayoutStatement {
  id          String   @id @default(uuid()) @db.Uuid
  invoiceId   String   @unique @db.Uuid
  paymentId   String   @unique @db.Uuid
  currency    String   @default("USD") @db.Char(3)
  amountCents Int
  createdAt   DateTime @default(now()) @db.Timestamptz(3)

  invoice Invoice @relation(fields: [invoiceId], references: [id], onDelete: Restrict)
  payment Payment @relation(fields: [paymentId], references: [id], onDelete: Restrict)

  @@index([createdAt, id])
}
```

## Integrity rules for the first migration

The schema above declares PKs, FKs, unique constraints and query indexes. The [initial migration](../apps/api/prisma/migrations/20261121000000_init/migration.sql) adds the following named PostgreSQL checks and partial unique indexes in SQL. [Prisma guidance on PostgreSQL check constraints](https://docs.prisma.io/docs/orm/v7/more/troubleshooting/check-constraints)

- Unique `Bid.loadId` where `status = 'ACCEPTED'`. Unique `(TrackingCheckpoint.shipmentId, kind)` where `kind <> 'GPS'`. Unique `Payment.invoiceId` where `status IN ('PENDING','SUCCEEDED')`.
- Require normalized lowercase trimmed `User.email`. Require `Load.pickupReadyAt < deliveryBy`. Check all latitudes between −90 and 90 and all longitudes between −180 and 180. Require checkpoint coordinates together and exactly when `kind = 'GPS'`. Require positive sequences and offer revisions, and a nonnegative `CarrierProfile.verificationRevision`. Require a null `actorUserId` and `clientEventId` for system `ASSIGNED` and both IDs for carrier checkpoints.
- Require positive file sizes up to 10 MiB for insurance and 5 MiB for POD. Allow `image/jpeg` and `image/png` on both records, and `application/pdf` on insurance only.
- Check bid offers and accepted rates are `50..90000000` USD cents. Check all settlement currencies are `USD`, payment and invoice totals are `50..99999999` cents, `linehaulCents` is in the agreed rate range, `detentionCents >= 0`, and `totalCents = linehaulCents + detentionCents`. For detention, require `departedAt >= arrivedAt`, nonnegative `freeMinutes` and `hourlyRateCents`, `billableSeconds` between `0` and `604800`, and nonnegative `amountCents`. Require positive payout `amountCents` within the invoice total range.
- Require `Invoice.paidAt` exactly when `status = 'PAID'` and `Payment.resolvedAt` exactly for terminal statuses. Require both Stripe IDs on a `SUCCEEDED` payment and `checkoutExpiresAt > createdAt`. PostgreSQL permits multiple null values in the unique Stripe ID and client event key constraints.

## Transaction and service invariants

- Use short Prisma interactive `Serializable` transactions for competing writes. For retryable transaction conflicts such as `P2034`, retry up to four times with exponential backoff and full jitter. For each retry, sample a delay uniformly from zero through the smaller of 250 ms and 20 ms × 2ⁿ, with n starting at zero. Re-read state and check permissions on each retry. Preserve deterministic replay results for acceptance, checkpoints, POD and payment operations as specified in [the API](API_CONTRACTS.md). Translate unique conflicts into that operation's replay or domain conflict case. Keep network and file I/O outside interactive transactions. [Prisma transaction guidance](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions)
- Authentication creates the user and its carrier profile, if applicable, in one transaction. Services enforce user roles on ownership and review relations, including that offer authors are the two participating accounts. Verification submissions require an insurance file, a license and a safety rating and increment `verificationRevision`. Reviews require a pending profile with the expected revision. Every review stores its admin and timestamp, and rejected submissions require a reason.
- Bidding checks the load and carrier in the transaction that creates an offer. `currentRevision` points at the latest contiguous offer. Accepting verifies the exact carrier-authored revision, shipper ownership, carrier approval and matching load on the winning bid. In the same transaction, accept that bid, close the other active bids, mark the load `ASSIGNED` and insert the matching shipment and its first checkpoint. A cancellation closes active bids and sets the load `CANCELLED` in one transaction.
- Tracking appends checkpoint sequences and updates the shipment projection in one transaction. The milestone order is in [workflows](WORKFLOW.md). Event timestamps are nondecreasing by sequence. Only the assigned carrier appends tracking events or POD. POD completion inserts the proof and `DELIVERED` checkpoint, closes the load as `COMPLETED`, and inserts the invoice and both detention rows atomically. Create invoice snapshots from the accepted rate and the two checkpoint windows. Keep snapshots immutable after issue except for invoice payment status and `paidAt`.
- Billing reserves the pending attempt in a transaction before attempting Checkout creation. On verified success, update the payment and invoice and insert the single payout statement in one transaction. Require payment and payout to match invoice amount and currency, and the statement's payment to belong to its invoice. Resolve a still-`PENDING` payment as `FAILED` when a matching expired and unpaid Checkout Session is confirmed by direct retrieval or a verified webhook, or when it has no stored session ID and `now > checkoutExpiresAt`. Recheck the payment and invoice state in the write transaction. When failing an expired reservation without a stored session ID, reserve the replacement in the same transaction. `FAILED`, `SUCCEEDED` and `PAID` are terminal. See [payment workflow](WORKFLOW.md#13-stripe-test-payment).
- All domain FKs use `Restrict`. Keep users, offers, shipment histories and financial records for the demo. Cancellation and rejection are state changes. The only file replacement is the current insurance certificate while verification is editable. The application has no hard-delete endpoints.
