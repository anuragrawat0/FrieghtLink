# FreightLink

FreightLink is a web app that connects people who need to move goods (shippers) with truck companies (carriers).

A shipper posts a load. Carriers send their price, and the shipper picks one. Both can follow the delivery on a map. After delivery, the shipper gets an invoice and can pay it online.

This is a demo project. The GPS is simulated and no real money is used.

## What you can do

- **Shipper:** post loads, compare bids, make counteroffers, track deliveries and pay invoices
- **Carrier:** upload insurance, bid on loads, update the delivery status, upload proof of delivery and see payouts
- **Admin:** approve carriers and view reports on prices, delivery times and carriers

## Built with

- Next.js and React for the website
- Fastify and Socket.IO for the API and live updates
- PostgreSQL and Prisma for the database
- Leaflet and OpenStreetMap for the map
- Stripe (test mode) for payments

## What to install

1. [Git](https://git-scm.com/downloads)
2. [Node.js 24](https://nodejs.org/)
3. [Docker Desktop](https://www.docker.com/products/docker-desktop/), or Docker with Compose on Linux

Docker runs the database, so you don't need to install PostgreSQL.

## Run FreightLink

**1. Download the project**

```sh
git clone https://github.com/anuragrawat0/FrieghtLink.git
cd FrieghtLink
```

**2. Create the settings file**

Make a copy of `.env.example` and name it `.env`.

**3. Fill in `.env`**

| Setting | What to put |
| --- | --- |
| `POSTGRES_PASSWORD` | Any password with only letters and numbers |
| `DATABASE_URL` | Replace the password in this line with the same password |
| `JWT_SECRET` | A random key, made with the command below |
| `DEMO_ADMIN_EMAIL` | The email you want for the admin login |
| `DEMO_ADMIN_PASSWORD` | A password of 12 to 128 characters |
| `DEMO_SAMPLE_PASSWORD` | A password of 12 to 128 characters for the sample accounts |

To make the random key, run this and copy the result:

```sh
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

**4. Start the app**

Open Docker Desktop first, then run:

```sh
npm ci
npm run dev
```

This starts the database, the API and the website. Open http://localhost:3000 in your browser. Press `Ctrl+C` to stop the website and the API.

**5. Add sample data (optional)**

Keep the app running and open a second terminal in the same folder:

```sh
npm run seed:sample
```

You can then log in with these accounts, using your `DEMO_SAMPLE_PASSWORD`:

- Shipper: `sample-shipper1@freightlink.test`
- Carrier: `sample-carrier1@freightlink.test`

For the admin account, use the email and password you set in `.env`. The [demo guide](docs/DEMO.md) shows you around the app.

## Run everything in Docker

You can also run the whole app in Docker. Do steps 1 to 3 above, then run:

```sh
docker compose up --build
```

To add the sample data:

```sh
docker compose exec api npm run seed:sample
```

## Dataset

The reports use real truck freight data from the Freight Analysis Framework (FAF6), published by the U.S. Bureau of Transportation Statistics.

Dataset link: https://www.bts.gov/faf

**You don't need to download it to run the app.** A small version is already in the project. To build that file again from the original data:

1. Download the FAF6 data in CSV format from the link above. You need the file named `FAF6_0.csv`.
2. Put `FAF6_0.csv` in the main project folder.
3. Run:

```sh
node scripts/faf/build-faf-lanes.mjs FAF6_0.csv
```

This updates `apps/api/src/modules/analytics/data/faf-truck-lanes.json`.

## Test payments (optional)

The app works without Stripe, but you can't pay invoices. To turn payments on:

1. Create a free [Stripe](https://stripe.com) account and install the [Stripe CLI](https://docs.stripe.com/stripe-cli).
2. Copy your test secret key (it starts with `sk_test_`) into `STRIPE_SECRET_KEY` in `.env`.
3. Run `stripe login`, then run this and leave it open:

```sh
stripe listen --events "checkout.session.completed,checkout.session.expired" --forward-to localhost:3001/api/v1/webhooks/stripe
```

4. Copy the secret it shows (it starts with `whsec_`) into `STRIPE_WEBHOOK_SECRET` in `.env`.
5. Restart the app.

Pay with the test card `4242 4242 4242 4242`, any future date and any 3-digit code.

## Run tests

```sh
npm test
```

Some tests need their own database. In `.env`, set `TEST_POSTGRES_PASSWORD` and use the same password in `TEST_DATABASE_URL`. Then run these one by one:

```sh
docker compose -p freightlink-smoke -f compose.test.yaml up -d --wait
npm run test:db
docker compose -p freightlink-smoke -f compose.test.yaml down -v --rmi local
```

The last command removes the test database.

## Common problems

- **The database does not start:** check that Docker Desktop is open.
- **The API does not start:** check that `JWT_SECRET` is filled in. Also check that both Stripe settings are filled in, or both are empty.
- **Database password error:** the password in `DATABASE_URL` must match `POSTGRES_PASSWORD`. Changing it in `.env` later does not change it in a database that already exists.
- **You are logged out after an hour:** this is normal. Log in again.

## Known limits

- There is no password reset or email verification.
- A load can't be cancelled or refunded after a carrier is assigned.
- Payouts are only shown as a record. No money is sent to the carrier.
- If Stripe reports a payment as failed and later as successful, the invoice is not marked as paid.

## More information

See the [docs](docs/) folder for the API, the database and how the app works.
