"use client";

import { Check, Circle, MapPin, MessageSquareText, Upload } from "lucide-react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { apiFetch } from "../../lib/api";
import { cn } from "../../lib/utils";
import { formatRate, type CarrierBid } from "../bids/types";
import type { Invoice, Payout } from "../billing/types";
import type { CarrierProfile } from "../carriers/types";
import { VerificationBadge } from "../carriers/VerificationBadge";
import type { Load } from "../loads/types";
import { readCheckpoints } from "../shipments/read-checkpoints";
import type { Shipment } from "../shipments/types";
import { ListTable, RowTitle, type Column } from "../ui/list-table";
import { EmptyState, errorMessage, PageHeader, RetryPanel } from "../ui/page";
import { Lane, LocalTime, Notice } from "../ui/presentation";
import { useKeptQuery, type Screen } from "../ui/use-kept-query";
import { useLiveEvents } from "../ui/use-live-refresh";
import { Attention, ListPanel, LiveTile, nextArrival, OverviewSkeleton, readAll, Stat, StatStrip, type AttentionItem, type Rows } from "./parts";

const events = ["carrier:verificationChanged", "bid:updated", "load:assigned", "load:availability", "invoice:updated", "payout:created"];
const maxItems = 6;

type Work = { bids: Rows<CarrierBid>; transit: Rows<Shipment>; assigned: Rows<Shipment>; invoices: Rows<Invoice>; payouts: Payout[]; items: AttentionItem[] };
type View = { profile: CarrierProfile; work?: Work };

async function nextCheckpoint(shipment: Shipment, load: CarrierBid["load"], signal: AbortSignal): Promise<AttentionItem> {
  const last = shipment.status === "IN_TRANSIT" ? undefined : (await readCheckpoints(shipment.id, signal)).at(-1)?.kind;
  const proof = shipment.deliveryArrivedAt !== null;
  const title = proof ? "Upload proof of delivery" : shipment.status === "IN_TRANSIT" ? "Record your arrival at delivery"
    : last === "PICKUP_ARRIVAL" ? "Record the pickup" : "Record your arrival at pickup";
  return {
    key: shipment.id, icon: proof ? Upload : MapPin, title, primary: proof,
    detail: shipment.status === "IN_TRANSIT" ? <>{load.description}, {load.pickupCity} to {load.deliveryCity}</> : <>{load.pickupCity} to {load.deliveryCity}, ready <LocalTime value={load.pickupReadyAt} /></>,
    action: "Open shipment", href: `/carrier/shipments/${shipment.id}`,
  };
}

async function readView(signal: AbortSignal): Promise<View> {
  const { data: profile } = await apiFetch<CarrierProfile>("/carriers/me", { signal });
  if (profile.verificationStatus !== "APPROVED") return { profile };
  const [bids, booked, transit, assigned, invoices, payouts] = await Promise.all([
    readAll<CarrierBid>("/bids?status=ACTIVE", signal), readAll<CarrierBid>("/bids?status=ACCEPTED", signal),
    readAll<Shipment>("/shipments?status=IN_TRANSIT", signal), readAll<Shipment>("/shipments?status=ASSIGNED", signal),
    readAll<Invoice>("/invoices?status=ISSUED", signal), apiFetch<Payout[]>("/payout-statements?limit=5", { signal }),
  ]);
  // The load of a shipment comes with the bid that won it. Only a carrier with more accepted bids than one list holds can miss one.
  const loads = new Map(booked.rows.map(({ id, load }) => [id, load]));
  const loadOf = async ({ acceptedBidId, loadId }: Shipment) => loads.get(acceptedBidId) ?? (await apiFetch<Load>(`/loads/${loadId}`, { signal })).data;
  // The newest counteroffers and the shipments furthest along come first.
  const countered = bids.rows.filter((bid) => bid.currentOffer.authorRole === "SHIPPER");
  const moving = [...transit.rows, ...assigned.rows];
  const shownOffers = countered.slice(0, Math.max(maxItems - moving.length, maxItems / 2));
  const items = await Promise.all([
    ...shownOffers.map(({ id, loadId, load, currentOffer }): AttentionItem => ({
      key: id, icon: MessageSquareText, primary: true, title: `Shipper countered at ${formatRate(currentOffer.amountCents)}`,
      detail: `${load.description}, ${load.pickupCity} to ${load.deliveryCity}`, action: "Review offer", href: `/carrier/loads/${loadId}`,
    })),
    ...moving.slice(0, maxItems - shownOffers.length).map(async (shipment) => nextCheckpoint(shipment, await loadOf(shipment), signal)),
  ]);
  return { profile, work: { bids, transit, assigned, invoices, payouts: payouts.data, items } };
}

const payoutColumns: Column<Payout>[] = [
  { header: "Load", className: "w-[50%]", cell: (payout) => <RowTitle href={`/carrier/payout-statements/${payout.id}`} title={<Lane lane={payout} />} detail={payout.loadDescription} /> },
  { header: "Paid by", className: "w-[20%]", cell: (payout) => payout.shipperDisplayName },
  { header: "Date", className: "w-[16%]", cell: (payout) => <LocalTime value={payout.createdAt} /> },
  { header: "Amount", className: "w-[14%]", align: "right", beside: true, cell: (payout) => <span className="font-medium">{formatRate(payout.amountCents)}</span> },
];

function Verification({ profile }: { profile: CarrierProfile }) {
  const { verificationStatus: status, reviewNote, verificationSubmittedAt } = profile;
  const pending = status === "PENDING";
  const rejected = status === "REJECTED";
  const steps = [["Motor carrier license", profile.motorCarrierLicense], ["Safety rating", profile.safetyRating], ["Insurance certificate", profile.insurance], ["Submitted for review", pending]] as const;
  const missing = steps.slice(0, 3).filter(([, value]) => !value).length;
  return <div className="mt-6 flex flex-wrap items-stretch gap-5">
    <section aria-label="Verification" className="panel flex min-w-0 flex-[1.6_1_26rem] flex-col items-start p-[clamp(1.25rem,2.4vw,2rem)]">
      <VerificationBadge status={status} />
      <h2 className="mt-4 text-lg font-medium">{pending ? "Your profile is with an admin" : rejected ? "Your profile was not approved" : missing ? "Finish your profile to start bidding" : "Your profile is ready to submit"}</h2>
      <p className="mt-2 max-w-120 text-ink-soft">{pending ? "They read your license, safety rating and insurance certificate. Open loads and bidding unlock as soon as it is approved, and this page updates by itself."
        : rejected ? "Fix what the reviewer asked for, then submit the profile again." : "An admin checks three things before you can see loads and bid on them."}</p>
      {rejected && reviewNote && <Notice className="mt-4">{reviewNote}</Notice>}
      {pending && verificationSubmittedAt && <p className="mt-4 text-sm text-ink-muted">Submitted <LocalTime value={verificationSubmittedAt} /></p>}
      <div className="mt-6"><Button asChild variant={pending ? "outline" : "default"}><Link href="/carrier">{pending ? "View profile" : rejected ? "Update profile" : missing ? "Complete profile" : "Review and submit"}</Link></Button></div>
    </section>
    <section aria-label="Profile checklist" className="panel min-w-0 flex-[1_1_18rem] p-6">
      <h2 className="text-md font-medium">What an admin needs</h2>
      <ul className="mt-3">{steps.map(([label, value]) => {
        const Icon = value ? Check : Circle;
        return <li key={label} className="flex items-center gap-3 border-line-soft py-3 not-last:border-b">
          <Icon aria-hidden="true" className={cn("size-4.5", value ? "text-good" : "text-marker")} strokeWidth={2.2} /><span className="flex-1">{label}</span>
          <span className="text-sm text-ink-muted">{value ? "Done" : "To do"}</span>
        </li>;
      })}</ul>
    </section>
  </div>;
}

export const carrierOverview: Screen<"", View> = { name: "overview", first: () => "", read: (_, signal) => readView(signal) };

export function CarrierOverview() {
  const { shown, error, blocked, refresh, retry, retrying } = useKeptQuery(carrierOverview, carrierOverview.first);
  useLiveEvents(refresh, events);

  if (blocked) return <RetryPanel page title="The overview did not load" message={errorMessage(error, "Could not load the overview.")} retry={retry} retrying={retrying} />;
  if (!shown) return <OverviewSkeleton />;
  const view = shown.value;
  const notice = error !== undefined && <Notice className="mt-5" retry={retry}>{errorMessage(error, "Could not update the overview.")}</Notice>;
  if (!view.work) return <><PageHeader title="Overview" />{notice}<Verification profile={view.profile} /></>;

  const { bids, transit, assigned, invoices, payouts, items } = view.work;
  const next = nextArrival(transit.rows);
  const toAnswer = bids.rows.filter((bid) => bid.currentOffer.authorRole === "SHIPPER").length;
  const [latest] = payouts;
  return <>
    <PageHeader title="Overview"><Button asChild><Link href="/carrier/loads">Find a load</Link></Button></PageHeader>
    {notice}
    <StatStrip>
      <Stat label="Active bids" value={bids.count}>{toAnswer ? `${toAnswer} waiting for your answer` : bids.rows.length ? "All with the shippers" : "No offers out"}</Stat>
      <Stat label="In transit" value={transit.count}>{next?.currentEtaAt ? <>{transit.rows.length === 1 ? "Arriving" : "Next arrival"} <LocalTime short value={next.currentEtaAt} /></>
        : next ? "At the delivery" : assigned.rows.length ? `${assigned.count} waiting for pickup` : "Nothing on the road"}</Stat>
      <Stat label="Unpaid invoices" value={`${formatRate(invoices.rows.reduce((sum, { totalCents }) => sum + totalCents, 0))}${invoices.more ? "+" : ""}`}>
        {invoices.rows.length ? `${invoices.count} ${invoices.rows.length === 1 ? "invoice" : "invoices"} with shippers` : "Every invoice is paid"}</Stat>
      <Stat label="Latest payout" value={latest ? formatRate(latest.amountCents) : "None yet"}>{latest ? <LocalTime value={latest.createdAt} /> : "Follows a paid invoice"}</Stat>
    </StatStrip>
    <div className="mt-5 flex flex-wrap items-stretch gap-5">
      <Attention items={items} empty="Counteroffers and the next checkpoint of each shipment show up here." />
      <LiveTile id={next?.id} role="carrier" onUpdate={refresh} empty="Once you record a pickup, the route shows here." />
    </div>
    <ListPanel title="Latest payouts" href="/carrier/payout-statements" link="All payouts">
      {payouts.length ? <ListTable label="Latest payouts" columns={payoutColumns} rows={payouts} />
        : <EmptyState title="No payouts yet">When a shipper pays an invoice, your statement appears here.</EmptyState>}
    </ListPanel>
  </>;
}
