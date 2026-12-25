# FreightLink design handoff

These files are the visual source of truth for the UI revamp. Where they differ from the prompt's design or motion values, these files win. `docs/` still wins on behaviour, data, permissions and error codes.

## Files

| File | Screen | Phase |
| --- | --- | --- |
| `Foundations.dc.html` | Colour, type, shadows, radius, controls, motion timings. Read first. | 1 |
| `Sidebar.dc.html` | App shell nav for all three roles | 1 |
| `Main.dc.html` | Landing page | 1 |
| `Shipment.dc.html` | Shipment tracking, carrier view | 1 |
| `LandingPhone.dc.html`, `ShipmentPhone.dc.html` | Wrappers that show those two at 390 px | 1 |
| `Controls.dc.html` | Buttons and their states, date and time picker, sign-out dialog. Replaces every existing control. | 2 |
| `CreateLoad.dc.html` | Post a load, with city search and live route preview | 2 |
| `Overview.dc.html` | Shipper overview | 2 |
| `Negotiation.dc.html` | Load detail and offer thread, shipper view | 2 |
| `Invoice.dc.html` | Invoice, shipper view | 3 |
| `Analytics.dc.html` | Admin analytics, bento layout | 2 |

Each file is HTML with inline styles, so read exact sizes, colours and spacing from the source. `{{name}}` is a value returned by the script at the bottom of the file; `<sc-for>` is a loop and `<sc-if>` a condition. Rebuild everything with Tailwind tokens and shadcn/ui. Do not copy the inline styles or this template syntax into the app.

## Build it differently from the mockup

- **Maps.** `region.svg` stands in for Leaflet with desaturated OpenStreetMap tiles. Keep the markers, trail, dashed remainder and visible attribution. `us-dots.svg` is real and can be used in the landing hero.
- **Landing sections.** The sections in `Main.dc.html` replace the landing list in the prompt.
- **Live demo in the landing.** Render the real tracking component with local sample data and a visible "Sample shipment" label. It must not call the API or need sign-in. Its map can load when it comes near the viewport.
- **Landing story.** Pin the section for one full screen of scroll per stop, with scrub 1, so it reads slowly. The truck can also be dragged on desktop: dragging updates the scroll position, so scroll and drag can never disagree. On release it settles on the nearest stop. Arrow keys move it one stop. On touch and with reduced motion, tap a stop instead.
- **Detention slider.** Use a native range input styled with our tokens and the real formula from WORKFLOW section 12.
- **Popovers and dialogs.** No native datalist, select popup, date input or `confirm()` anywhere. Popovers match the width and left edge of their field, 6 px below it. Set `color-scheme: light` on the root.
- **Truck tonnage.** The mockup is static. Count the numbers up and grow the bars once, together, when they enter the viewport.
- **Phone nav.** The mockup scrolls the nav sideways. Build a menu button that opens a sheet.
- **Sidebar.** Pin the account card to the bottom of the viewport and give it a sign-out action.
- **Sample content.** Names, loads and amounts are examples. Never hardcode them in app screens.

## Where the data comes from

All of it fits the current API. Do not add endpoints.

| On screen | Source |
| --- | --- |
| Lane on a shipment | `ShipmentDetail.load`, or `GET /loads/:loadId` for list rows |
| Carrier name on a shipment (shipper and admin) | `GET /bids/:acceptedBidId`, `carrierDisplayName` |
| Active bids count | `GET /loads/:loadId/bids?status=ACTIVE` for each open load |
| Distance done and remaining | Haversine between pickup, latest GPS checkpoint and delivery. Label as straight-line in a tooltip. |
| "Before the deadline" | `Load.deliveryBy` minus `currentEtaAt` or `deliveryArrivedAt`. Show a late state in red. |
| Stop times on the invoice | `InvoiceDetail.detentionCharges`. The clock-start note also needs `Load.pickupReadyAt`. |
| Route preview when posting | Same Haversine and 65 km/h rule as the ETA. Label both values as estimates. |
| Analytics map | City coordinates from `features/loads/cities.ts`. Skip a lane if a city is missing there and say how many were skipped. |
| Analytics totals | Weighted from the lane and carrier rows |

## Effects: what to use and what to avoid

Use exactly these library effects, landing only, restyled with our tokens. Check each name and install command in the library's current docs first.

| Effect | Source | Where |
| --- | --- | --- |
| Animated Beam | Magic UI | "Paid means paid out" |
| Number Ticker | Magic UI | Truck tonnage |

Aceternity's Sticky Scroll Reveal is a useful reference for the story section, but build that section with GSAP because the truck and route line have to follow the scroll too.

A bento layout belongs on admin analytics only: one dark map tile, one cobalt tile, the rest white, each answering one question.

Avoid: bento on the landing page, glass panels, gradient text or glows, serif headlines on beige, sparkles, 3D tilt cards, scroll hijacking, and any motion that does not explain something.

## Not drawn, follow the same system

Carrier overview, admin landing, loads list, open loads, my bids, shipments list, invoices list, payouts, carrier profile, carrier review, and every loading, empty, error and late state.
