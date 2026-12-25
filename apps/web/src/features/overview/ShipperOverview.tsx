"use client";

import { Check, MessageSquareText, ReceiptText } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatRate, isAgreed, mayBeAgreed, type Bid, type BidDetail } from "../bids/types";
import type { Invoice } from "../billing/types";
import { CreateLoadButton, RecentLoads } from "../loads/LoadsPage";
import type { Load } from "../loads/types";
import type { Shipment } from "../shipments/types";
import { EmptyState, errorMessage, PageHeader, RetryPanel } from "../ui/page";
import { LocalTime, Notice } from "../ui/presentation";
import { useKeptQuery, type Screen } from "../ui/use-kept-query";
import { useLiveEvents } from "../ui/use-live-refresh";
import { Attention, ListPanel, LiveTile, nextArrival, OverviewSkeleton, readAll, Stat, StatStrip, type AttentionItem, type Rows } from "./parts";

const events = ["bid:updated", "load:assigned", "invoice:updated", "payment:updated"];
/** Bids are read per load, so only for the newest open ones. */
const bidLoads = 20;
const maxItems = 5;

type LoadBids = { load: Load; bids: Rows<Bid>; agreed: Set<string> };
type View = { open: Rows<Load>; offers: LoadBids[]; transit: Rows<Shipment>; invoices: Rows<Invoice>; completed: Rows<Load>; delivered: Rows<Shipment>; recent: Load[] };

async function readBids(load: Load, signal: AbortSignal): Promise<LoadBids> {
  const bids = await readAll<Bid>(`/loads/${load.id}/bids?status=ACTIVE`, signal);
  const details = await Promise.all(bids.rows.filter(mayBeAgreed).map(async (bid) => (await apiFetch<BidDetail>(`/bids/${bid.id}`, { signal })).data));
  return { load, bids, agreed: new Set(details.filter(isAgreed).map(({ id }) => id)) };
}

async function readView(signal: AbortSignal): Promise<View> {
  const [open, transit, invoices, completed, delivered, recent] = await Promise.all([
    readAll<Load>("/loads?status=OPEN", signal), readAll<Shipment>("/shipments?status=IN_TRANSIT", signal), readAll<Invoice>("/invoices?status=ISSUED", signal),
    readAll<Load>("/loads?status=COMPLETED", signal), readAll<Shipment>("/shipments?status=DELIVERED", signal), apiFetch<Load[]>("/loads?limit=5", { signal }),
  ]);
  const offers = await Promise.all(open.rows.slice(0, bidLoads).map((load) => readBids(load, signal)));
  return { open, offers, transit, invoices, completed, delivered, recent: recent.data };
}

function sumOf(invoices: Rows<Invoice>) {
  return `${formatRate(invoices.rows.reduce((sum, { totalCents }) => sum + totalCents, 0))}${invoices.more ? "+" : ""}`;
}

function attentionItems({ offers, invoices }: View): AttentionItem[] {
  const about = (load: { pickupCity: string; deliveryCity: string }, description: string) => `${description}, ${load.pickupCity} to ${load.deliveryCity}`;
  const waiting = offers.flatMap(({ load, bids, agreed }) => bids.rows.filter((bid) => bid.currentOffer.authorRole === "CARRIER").map((bid) => ({ load, bid, agreed: agreed.has(bid.id), only: bids.rows.length === 1 })));
  const item = ({ load, bid, agreed, only }: (typeof waiting)[number]): AttentionItem => {
    const amount = formatRate(bid.currentOffer.amountCents);
    return {
      key: bid.id, icon: agreed ? Check : MessageSquareText, primary: agreed, detail: about(load, load.description), href: `/shipper/loads/${load.id}`,
      title: agreed ? `${bid.carrierDisplayName} agreed to ${amount}` : only && bid.currentRevision === 1 ? `First bid on your load: ${amount}` : `${bid.carrierDisplayName} offers ${amount}`,
      action: agreed ? "Review offer" : "See bid",
    };
  };
  const bills: AttentionItem[] = invoices.rows.length > 2
    ? [{ key: "invoices", icon: ReceiptText, title: `${invoices.count} invoices to pay, ${sumOf(invoices)} in total`, detail: "Each one covers a single delivered load", action: "View invoices", href: "/shipper/invoices" }]
    : invoices.rows.map((invoice) => ({ key: invoice.id, icon: ReceiptText, title: `Invoice issued for ${formatRate(invoice.totalCents)}`, detail: about(invoice, invoice.loadDescription), action: "View invoice", href: `/shipper/invoices/${invoice.id}` }));
  const all = [...waiting.filter(({ agreed }) => agreed).map(item), ...bills, ...waiting.filter(({ agreed }) => !agreed).map(item)];
  if (all.length <= maxItems) return all;
  return [...all.slice(0, maxItems - 1), { key: "more", icon: MessageSquareText, title: `${all.length - maxItems + 1} more waiting`, detail: "Open a load to see its bids", action: "See loads", href: "/shipper/loads" }];
}

/** Compares recorded arrivals with the deadlines of the same loads. */
function punctuality({ completed, delivered }: View) {
  const deadlines = new Map(completed.rows.map((load) => [load.id, load.deliveryBy]));
  const arrivals = delivered.rows.flatMap(({ loadId, deliveryArrivedAt }) => {
    const deadline = deadlines.get(loadId);
    return deadline && deliveryArrivedAt ? [Date.parse(deliveryArrivedAt) <= Date.parse(deadline)] : [];
  });
  const total = arrivals.length;
  const onTime = arrivals.filter(Boolean).length;
  if (!total) return "None delivered yet";
  if (onTime === total && !completed.more) return total === 1 ? "It arrived on time" : total === 2 ? "Both arrived on time" : "All arrived on time";
  return `${onTime} of ${completed.more ? "the latest " : ""}${total} arrived on time`;
}

export const shipperOverview: Screen<"", View> = { name: "overview", first: () => "", read: (_, signal) => readView(signal) };

export function ShipperOverview() {
  const { shown, error, blocked, refresh, retry, retrying } = useKeptQuery(shipperOverview, shipperOverview.first);
  useLiveEvents(refresh, events);

  if (blocked) return <RetryPanel page title="The overview did not load" message={errorMessage(error, "Could not load the overview.")} retry={retry} retrying={retrying} />;
  if (!shown) return <OverviewSkeleton />;
  const view = shown.value;
  const { open, offers, transit, invoices, completed, recent } = view;
  const bidCount = offers.reduce((sum, { bids }) => sum + bids.rows.length, 0);
  const moreBids = open.rows.length > bidLoads || offers.some(({ bids }) => bids.more);
  const next = nextArrival(transit.rows);

  return <>
    <PageHeader title="Overview"><CreateLoadButton /></PageHeader>
    {error !== undefined && <Notice className="mt-5" retry={retry}>{errorMessage(error, "Could not update the overview.")}</Notice>}
    <StatStrip>
      <Stat label="Open loads" value={open.count}>{bidCount}{moreBids && "+"} active {bidCount === 1 && !moreBids ? "bid" : "bids"}</Stat>
      <Stat label="In transit" value={transit.count}>{next?.currentEtaAt ? <>{transit.rows.length === 1 ? "Arriving" : "Next arrival"} <LocalTime short value={next.currentEtaAt} /></> : next ? "At the delivery" : "Nothing on the road"}</Stat>
      <Stat label="To pay" value={sumOf(invoices)}>{invoices.rows.length ? `${invoices.count} issued ${invoices.rows.length === 1 ? "invoice" : "invoices"}` : "No open invoices"}</Stat>
      <Stat label="Completed loads" value={completed.count}>{punctuality(view)}</Stat>
    </StatStrip>
    <div className="mt-5 flex flex-wrap items-stretch gap-5">
      <Attention items={attentionItems(view)} empty="New offers and issued invoices show up here." />
      <LiveTile shipment={next} role="shipper" onUpdate={refresh} empty="Once a carrier picks up one of your loads, you can follow it here." />
    </div>
    <ListPanel title="Recent loads" href="/shipper/loads" link="All loads">
      {recent.length ? <RecentLoads loads={recent} />
        : <EmptyState title="No loads yet" action={<CreateLoadButton />}>Post your first load and approved carriers can start bidding on it.</EmptyState>}
    </ListPanel>
  </>;
}
