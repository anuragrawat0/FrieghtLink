# FreightLink in seven minutes

Before presenting, start the stack, run the sample seed, and keep the Stripe sandbox listener running. Have the admin and sample-account credentials ready. Prepare a demo insurance PDF showing the carrier name and an unexpired date, and a small JPEG or PNG for proof of delivery. Use a normal window for the carrier and an incognito window for the admin and shipper. Open [FreightLink](http://localhost:3000) in both. See the [README](../README.md#run-freightlink) for setup.

## 0:00–0:55 · Register and submit for verification

**Normal window.** Choose **Register** and create a carrier with a new email address. On **Profile**, enter an MC number, select **SATISFACTORY**, and choose **Save profile**. Select the demo insurance file, choose **Upload certificate**, then **Submit for review**. Point out the **Pending review** badge.

Use a new MC number (e.g. `MC-100001`, `MC-100002`…) for each rehearsal.

## 0:55–1:40 · Review and approve

**Both windows.** In incognito, sign in as the admin and open **Carrier reviews**. Select the new carrier. Download the certificate and walk through the checklist for the matching name, expiry, MC number format and safety rating. Choose **Approve carrier**. Switch back to the carrier profile and point out **Approved** appearing without a reload.

## 1:40–2:30 · Post and publish a load

**Incognito window.** Sign out as admin and sign in as `sample-shipper3@freightlink.test`. Open **Loads**, choose **Create a load**, and enter `Demo freight to Boston`. Use the city picker to choose `New York, NY` and `Boston, MA`. Enter a pickup time today and a delivery deadline tomorrow in local time. Choose **Create and publish** and leave the load detail open.

## 2:30–3:45 · Negotiate and accept

**Both windows.** In the normal window, choose **Open loads** and open the demo load. Place a **$1,200.00** bid. In incognito, show the bid arriving live and send a **$1,100.00** counteroffer. In the normal window, choose **Agree to $1,100.00** when the counter appears. In incognito, choose **Carrier agreed — Accept**. Both sides see the assignment without reloading.

## 3:45–5:05 · Track the shipment and upload proof of delivery

**Both windows.** Open **View shipment** from the assignment on both sides. As the carrier, choose **Arrived at pickup**, then **Picked up** and **Continue**. Show the ETA, then choose **Simulate GPS** a few times and watch the pins, trail and timeline update on the shipper's map. Record **Arrived at delivery** and confirm. Select the proof photo, choose **Upload proof of delivery**, and confirm. Both views show **Delivered** and an issued invoice.

## 5:05–6:30 · Show detention, pay and verify the payout

**Both windows.** In incognito, open **View invoice** from the live shipment and point out the linehaul and the two detention lines. The quick run stays within the two free hours at each stop. To show a charge, open **Invoices** and select the first seeded invoice marked **Issued**. On a fresh run, it is the third row, below the live invoice and the newest seeded invoice marked **Paid**. Show its **$25.00** pickup detention for 30 billable minutes. In the normal window, sign out of the new carrier and sign in as `sample-carrier2@freightlink.test`, then leave **Payouts** open.

As the shipper, choose **Pay with Stripe** on the seeded invoice. Select **Card** if Checkout offers multiple payment methods. Use `4242 4242 4242 4242`, a future expiry, any three-digit CVC and the requested test contact details. After returning to FreightLink, show **Paid** on the invoice and the new statement in the carrier's **Payouts**. Open the statement and match its amount to the invoice total.

## 6:30–7:00 · Show sample analytics

**Incognito window.** Sign out as the shipper, sign in as the admin, and open **Analytics**. Select **Sample**. Point out the **Sample data** banner, the delivered shipment count, lane rates, transit times and carrier scorecards. The default date range covers a fresh seed.
