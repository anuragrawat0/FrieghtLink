"use client";

import { Check, MessageSquareText, ReceiptText } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatRate } from "../bids/types";
import { CreateLoadButton, RecentLoads } from "../loads/LoadsPage";
import type { Load } from "../loads/types";
import { EmptyState, errorMessage, PageHeader, RetryPanel } from "../ui/page";
import { LocalTime, Notice } from "../ui/presentation";
import { useKeptQuery, type Screen } from "../ui/use-kept-query";
import { useLiveEvents } from "../ui/use-live-refresh";
import { Attention, ListPanel, LiveTile, OverviewSkeleton, Stat, StatStrip, type AttentionItem } from "./parts";

const events = ["bid:updated", "load:assigned", "invoice:updated", "payment:updated"];
const maxItems = 5;

type About = { loadDescription: string; pickupCity: string; deliveryCity: string };
type WaitingOffer = About & { bidId: string; loadId: string; carrierDisplayName: string; amountCents: number; agreed: boolean; firstBid: boolean };
type Overview = {
  openLoads: number; activeBids: number; inTransit: number; completedLoads: number; unpaidInvoices: number; amountToPayCents: number;
  punctuality: { arrivals: number; onTime: number };
  nextArrival: { shipmentId: string; currentEtaAt: string | null } | null;
  /** Up to five waiting offers, agreed prices first, and the newest two unpaid invoices. `offerCount` covers every waiting offer. */
  attention: { offerCount: number; offers: WaitingOffer[]; invoices: (About & { id: string; totalCents: number })[] };
  recentLoads: Load[];
};

function attentionItems({ attention: { offerCount, offers, invoices }, unpaidInvoices, amountToPayCents }: Overview): AttentionItem[] {
  const about = ({ loadDescription, pickupCity, deliveryCity }: About) => `${loadDescription}, ${pickupCity} to ${deliveryCity}`;
  const item = (offer: WaitingOffer): AttentionItem => {
    const { bidId, loadId, carrierDisplayName, agreed, firstBid } = offer;
    const amount = formatRate(offer.amountCents);
    return {
      key: bidId, icon: agreed ? Check : MessageSquareText, primary: agreed, detail: about(offer), href: `/shipper/loads/${loadId}`,
      title: agreed ? `${carrierDisplayName} agreed to ${amount}` : firstBid ? `First bid on your load: ${amount}` : `${carrierDisplayName} offers ${amount}`,
      action: agreed ? "Review offer" : "See bid",
    };
  };
  const bills: AttentionItem[] = unpaidInvoices > 2
    ? [{ key: "invoices", icon: ReceiptText, title: `${unpaidInvoices} invoices to pay, ${formatRate(amountToPayCents)} in total`, detail: "Each one covers a single delivered load", action: "View invoices", href: "/shipper/invoices" }]
    : invoices.map((invoice) => ({ key: invoice.id, icon: ReceiptText, title: `Invoice issued for ${formatRate(invoice.totalCents)}`, detail: about(invoice), action: "View invoice", href: `/shipper/invoices/${invoice.id}` }));
  const all = [...offers.filter(({ agreed }) => agreed).map(item), ...bills, ...offers.filter(({ agreed }) => !agreed).map(item)];
  const total = offerCount + bills.length;
  if (total <= maxItems) return all;
  return [...all.slice(0, maxItems - 1), { key: "more", icon: MessageSquareText, title: `${total - maxItems + 1} more waiting`, detail: "Open a load to see its bids", action: "See loads", href: "/shipper/loads" }];
}

function punctualityText({ arrivals, onTime }: Overview["punctuality"]) {
  if (!arrivals) return "None delivered yet";
  if (onTime === arrivals) return arrivals === 1 ? "It arrived on time" : arrivals === 2 ? "Both arrived on time" : "All arrived on time";
  return `${onTime} of ${arrivals} arrived on time`;
}

export const shipperOverview: Screen<"", Overview> = {
  name: "overview", first: () => "", read: async (_, signal) => (await apiFetch<Overview>("/overview", { signal })).data,
};

export function ShipperOverview() {
  const { shown, error, blocked, refresh, retry, retrying } = useKeptQuery(shipperOverview, shipperOverview.first);
  useLiveEvents(refresh, events);

  if (blocked) return <RetryPanel page title="The overview did not load" message={errorMessage(error, "Could not load the overview.")} retry={retry} retrying={retrying} />;
  if (!shown) return <OverviewSkeleton />;
  const view = shown.value;
  const { openLoads, activeBids, inTransit, unpaidInvoices, nextArrival: next, recentLoads } = view;

  return <>
    <PageHeader title="Overview"><CreateLoadButton /></PageHeader>
    {error !== undefined && <Notice className="mt-5" retry={retry}>{errorMessage(error, "Could not update the overview.")}</Notice>}
    <StatStrip>
      <Stat label="Open loads" value={openLoads}>{activeBids} active {activeBids === 1 ? "bid" : "bids"}</Stat>
      <Stat label="In transit" value={inTransit}>{next?.currentEtaAt ? <>{inTransit === 1 ? "Arriving" : "Next arrival"} <LocalTime short value={next.currentEtaAt} /></> : next ? "At the delivery" : "Nothing on the road"}</Stat>
      <Stat label="To pay" value={formatRate(view.amountToPayCents)}>{unpaidInvoices ? `${unpaidInvoices} issued ${unpaidInvoices === 1 ? "invoice" : "invoices"}` : "No open invoices"}</Stat>
      <Stat label="Completed loads" value={view.completedLoads}>{punctualityText(view.punctuality)}</Stat>
    </StatStrip>
    <div className="mt-5 flex flex-wrap items-stretch gap-5">
      <Attention items={attentionItems(view)} empty="New offers and issued invoices show up here." />
      <LiveTile id={next?.shipmentId} role="shipper" onUpdate={refresh} empty="Once a carrier picks up one of your loads, you can follow it here." />
    </div>
    <ListPanel title="Recent loads" href="/shipper/loads" link="All loads">
      {recentLoads.length ? <RecentLoads loads={recentLoads} />
        : <EmptyState title="No loads yet" action={<CreateLoadButton />}>Post your first load and approved carriers can start bidding on it.</EmptyState>}
    </ListPanel>
  </>;
}
