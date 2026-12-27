"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { toast } from "sonner";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { apiFetch, ApiError } from "../../lib/api";
import { useRequestScope } from "../../lib/use-request-scope";
import { cn } from "../../lib/utils";
import { OfferForm, OfferThread, type OfferAction } from "../bids/OfferThread";
import { formatRate, isAgreed, type Bid, type BidDetail } from "../bids/types";
import type { Shipment } from "../shipments/types";
import type { ActionPhase } from "../ui/action-button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { swap } from "../ui/motion";
import { EmptyState, errorMessage, Loading, PageHeader, Pager, pageSize, RetryPanel } from "../ui/page";
import { Lane, LocalTime, Notice, StatusBadge } from "../ui/presentation";
import { useKeptQuery, type Source } from "../ui/use-kept-query";
import { useLiveEvents } from "../ui/use-live-refresh";
import { LoadEditor, type LoadAction } from "./LoadEditor";
import { RoutePreview } from "./RoutePreview";
import type { Load, LoadInput, LoadRole } from "./types";

type Assignment = { shipmentId: string; carrier: string; rateCents: number };
type View = { load: Load; bids: BidDetail[]; offset: number; hasMore: boolean; assignment?: Assignment };
type Action = OfferAction | LoadAction | "cancel";

const events = { shipper: ["bid:updated", "load:assigned"], carrier: ["bid:updated", "load:assigned", "load:availability", "carrier:verificationChanged"] };
/** The API answers a carrier's offer with one of these once the load has closed. A bid only closes together with its load. */
const closedCodes = ["LOAD_NOT_OPEN", "BID_NOT_ACTIVE"];
const closedReason = "The shipper chose another carrier or cancelled the load.";

async function readView(id: string, role: LoadRole, offset: number, signal: AbortSignal): Promise<View> {
  const { data: load } = await apiFetch<Load>(`/loads/${id}`, { signal });
  if (load.status === "DRAFT") return { load, bids: [], offset, hasMore: false };
  const shipper = role === "shipper";
  const list = shipper ? `/loads/${id}/bids?` as const : `/bids?loadId=${id}&` as const;
  const assigned = load.status === "ASSIGNED" || load.status === "COMPLETED";
  const [bids, accepted, shipments] = await Promise.all([
    apiFetch<Bid[]>(`${list}limit=${shipper ? pageSize : 1}&offset=${offset}`, { signal }),
    assigned ? apiFetch<Bid[]>(`${list}status=ACCEPTED&limit=1`, { signal }) : undefined,
    assigned ? apiFetch<Shipment[]>(`/shipments?loadId=${id}&limit=1`, { signal }) : undefined,
  ]);
  const details = await Promise.all(bids.data.map(async (bid) => (await apiFetch<BidDetail>(`/bids/${bid.id}`, { signal })).data));
  const [bid, shipment] = [accepted?.data[0], shipments?.data[0]];
  return {
    load, bids: details, offset, hasMore: shipper && (bids.meta?.hasMore ?? false),
    assignment: bid && shipment && { shipmentId: shipment.id, carrier: bid.carrierDisplayName, rateCents: shipment.acceptedRateCents },
  };
}

const loadPage = (role: LoadRole): Source<{ id: string; offset: number }, View> => ({ name: "load", read: ({ id, offset }, signal) => readView(id, role, offset, signal) });
const pages = { shipper: loadPage("shipper"), carrier: loadPage("carrier") };

/** What a bid needs from the shipper, most pressing first. */
function standing(bid: BidDetail) {
  if (bid.status === "ACCEPTED") return { rank: 0, note: "Accepted", good: true };
  if (bid.status === "CLOSED") return { rank: 4, note: "Closed" };
  if (isAgreed(bid)) return { rank: 1, note: "Agreed to your price", good: true };
  return bid.currentOffer.authorRole === "CARRIER" ? { rank: 2, note: "New offer" } : { rank: 3, note: "Waiting for carrier" };
}

const mostPressing = (bids: BidDetail[]) => [...bids].sort((a, b) => standing(a).rank - standing(b).rank)[0];

function BidList({ bids, selected, onSelect, title, children }: { bids: BidDetail[]; selected?: string; onSelect: (id: string) => void; title: string; children?: ReactNode }) {
  return <section aria-label="Bids" className="panel min-w-0 flex-[1_1_20rem] p-3">
    <h2 className="px-3 pt-3 pb-3.5 text-md font-medium">{title}</h2>
    <ul className="grid gap-1">{bids.map((bid) => {
      const { note, good } = standing(bid);
      const current = bid.id === selected;
      return <li key={bid.id}><button type="button" aria-pressed={current} onClick={() => onSelect(bid.id)}
        className={cn("flex w-full items-center justify-between gap-3 rounded-[10px] px-3.5 py-4 text-left", current ? "bg-cobalt-soft/70 inset-ring-[1.5px] inset-ring-cobalt" : "hover:bg-raised")}>
        <span className="min-w-0"><span className="block font-medium [overflow-wrap:anywhere]">{bid.carrierDisplayName}</span><span className={cn("mt-0.5 block text-sm", good ? "text-good" : "text-ink-muted")}>{note}</span></span>
        <span className="shrink-0 text-[1.25rem] font-semibold tracking-[-0.025em] tabular-nums">{formatRate(bid.currentOffer.amountCents)}</span>
      </button></li>;
    })}</ul>
    {children && <div className="px-3">{children}</div>}
  </section>;
}

function OffersPanel({ title, bid, role, footer }: { title: string; bid: BidDetail; role: LoadRole; footer: ReactNode }) {
  return <section aria-label="Offers" className="panel flex min-h-120 min-w-0 flex-[2_1_30rem] flex-col overflow-hidden tabular-nums lg:min-h-160">
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line-soft px-5 py-5 sm:px-7 sm:py-6">
      <h2 className="text-[1.25rem] font-medium tracking-[-0.015em]">{title}</h2>
      <span className="text-sm text-ink-muted">Offers alternate, one at a time</span>
    </div>
    <OfferThread key={bid.id} bid={bid} role={role} />
    <div className="border-t border-line-soft px-5 py-5 sm:px-7 sm:py-6">{footer}</div>
  </section>;
}

function Outcome({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-4">
    <div><p className="text-md font-medium">{title}</p><p className="text-sm text-ink-muted">{children}</p></div>{action}
  </div>;
}

function DetailSkeleton() {
  return <Loading label="Loading load…">
    <Skeleton className="h-5 w-20" /><Skeleton className="mt-2 h-8 w-96 max-w-full" /><Skeleton className="mt-2 h-5 w-72 max-w-full" />
    <div className="mt-6 flex flex-wrap gap-5"><Skeleton className="h-80 flex-[1_1_20rem] rounded-xl" /><Skeleton className="h-120 flex-[2_1_30rem] rounded-xl lg:h-160" /></div>
  </Loading>;
}

export function LoadDetailPage({ role, id }: { role: LoadRole; id: string }) {
  const { shown, error, blocked, refresh, update, stop, ask, retry, retrying } = useKeptQuery(pages[role], { id, offset: 0 });
  const [selected, setSelected] = useState<string>();
  const [actionError, setActionError] = useState("");
  const [phase, setPhase] = useState<ActionPhase>("idle");
  const [active, setActive] = useState<Action>();
  const [cancelling, setCancelling] = useState(false);
  const [refused, setRefused] = useState(false);
  const [seen, setSeen] = useState(shown?.value.load);
  if (shown && shown.value.load !== seen) setSeen(shown.value.load);
  const { json: write } = useRequestScope();
  const shipper = role === "shipper";
  // A carrier without a bid can only read an open load, so this says that it has closed, but not how.
  const gone = !shipper && error instanceof ApiError && error.status === 404;

  useLiveEvents(refresh, events[role], id);

  // Start on the bid that needs a decision, then leave the choice to the reader.
  const onPage = shown?.value.bids ?? [];
  const bid = onPage.find((candidate) => candidate.id === selected) ?? mostPressing(onPage);
  useEffect(() => setSelected(bid?.id), [bid?.id]);

  const toPage = (offset: number) => ask({ id, offset });
  function start(action: Action) {
    stop();
    setActive(action);
    setPhase("busy");
    setActionError("");
  }
  const finish = {
    onSuccess: () => update(() => setPhase("idle")),
    onError: (failure: unknown) => {
      setPhase("idle");
      if (!shipper && failure instanceof ApiError && closedCodes.includes(failure.code)) setRefused(true);
      else setActionError(errorMessage(failure, "That did not go through. Try again."));
      refresh();
    },
  };
  function send(action: Action, path: `/${string}`, body?: object) {
    start(action);
    write(path, { init: { method: "POST", body: body && JSON.stringify(body) }, ...finish });
  }
  function submitDraft(action: LoadAction, input: LoadInput, changed: boolean) {
    const publish = () => write(`/loads/${id}/publish`, { init: { method: "POST" }, ...finish });
    start(action);
    if (action === "publish" && !changed) { publish(); return; }
    write(`/loads/${id}`, { init: { method: "PATCH", body: JSON.stringify(input) }, ...finish, onSuccess: action === "publish" ? publish : () => update(() => { setPhase("idle"); toast.success("Changes saved"); }) });
  }

  const readError = error !== undefined && !gone && (error instanceof ApiError && error.code === "CARRIER_NOT_APPROVED"
    ? "Your carrier profile has to be approved before you can see loads." : errorMessage(error, "Could not load the details."));
  // The route of a load that closes on screen stays, and only the form makes way for the message.
  const view: View | undefined = shown?.value ?? (gone && seen ? { load: seen, bids: [], offset: 0, hasMore: false } : undefined);
  if (gone && !view) return <RetryPanel page title="This load is no longer open" message={closedReason} retry={retry} retrying={retrying} />;
  if (blocked && !view) return <RetryPanel page title="This load did not open" message={readError || ""} retry={retry} retrying={retrying} />;
  if (!view) return <DetailSkeleton />;

  // The bids, their count and the pager all describe the page on screen, not the one still loading.
  const { load, bids, offset, hasMore, assignment } = view;
  const open = load.status === "OPEN" && !gone && !refused;
  const draft = load.status === "DRAFT";
  const offer = (target: Bid, amountCents: number, action: OfferAction = "offer") =>
    send(action, `/bids/${target.id}/offers`, { amountCents, expectedRevision: target.currentRevision });
  const shipmentLink = assignment && <Button asChild><Link href={`/${role}/shipments/${assignment.shipmentId}`}>View shipment</Link></Button>;
  const form = active === "accept" || active === "offer" ? { active, phase } : { phase: "idle" as const };
  const cancelButton = <Button type="button" variant="outline" disabled={phase === "busy"} onClick={() => setCancelling(true)}>Cancel load</Button>;

  function shipperFooter(target: BidDetail) {
    if (assignment) return <Outcome title={`Assigned to ${assignment.carrier} at ${formatRate(assignment.rateCents)}`} action={shipmentLink}>The other bids are closed.</Outcome>;
    if (!open || target.status !== "ACTIVE") return <p className="text-ink-muted">This bid is closed.</p>;
    const current = target.currentOffer;
    if (current.authorRole === "SHIPPER") return <p className="text-ink-muted">Your counteroffer is with {target.carrierDisplayName}. You can act again when they reply.</p>;
    return <OfferForm {...form} accept={isAgreed(target) ? "Carrier agreed — Accept" : `Accept ${formatRate(current.amountCents)}`} label="Or counter with" submitLabel="Send counteroffer"
      onAccept={() => send("accept", `/bids/${target.id}/accept`, { expectedRevision: target.currentRevision })} onOffer={(cents) => offer(target, cents)} />;
  }
  const closed = !open || bid?.status === "CLOSED";
  const closedTitle = load.status === "CANCELLED" ? "This load was cancelled" : "This load is no longer open";
  function carrierFooter(target: BidDetail) {
    if (target.status === "ACCEPTED") return <Outcome title={`You have this load at ${formatRate(target.currentOffer.amountCents)}`} action={shipmentLink}>Record the pickup and delivery on the shipment.</Outcome>;
    if (closed) return <Outcome title={closedTitle}>{target.status === "ACTIVE" ? "You can no longer change your bid." : `This bid is closed.${load.status === "CANCELLED" ? "" : ` ${closedReason}`}`}</Outcome>;
    const { authorRole, amountCents } = target.currentOffer;
    if (authorRole === "CARRIER") return <p className="text-ink-muted">{isAgreed(target) ? "You agreed to the shipper's price. The shipper confirms the booking." : "Your offer is with the shipper. You can act again when they reply."}</p>;
    return <OfferForm {...form} accept={`Agree to ${formatRate(amountCents)}`} label="Or counter with" submitLabel="Send counteroffer" note="The shipper will confirm the booking."
      onAccept={() => offer(target, amountCents, "accept")} onOffer={(cents) => offer(target, cents)} />;
  }
  /** Swaps the reply area when it is the other side's turn, and gives every revision an empty form. A closed load takes the form away at once. */
  const footer = (target: BidDetail) => !shipper && closed && target.status !== "ACCEPTED" ? carrierFooter(target) : <AnimatePresence mode="wait" initial={false}>
    <motion.div key={`${target.id}/${target.currentRevision}/${target.status}/${load.status}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swap}>
      {shipper ? shipperFooter(target) : carrierFooter(target)}
    </motion.div>
  </AnimatePresence>;

  const errors = [readError && <Notice key="read" retry={retry}>{readError}</Notice>, actionError && (shipper || !closed) && <Notice key="action">{actionError}</Notice>].filter(Boolean);
  return <>
    <PageHeader back={{ href: `/${role}/loads`, label: shipper ? "All loads" : "Open loads" }} title={<Lane lane={load} />}
      description={<>{load.description.replace(/\.$/, "")}. Ready <LocalTime value={load.pickupReadyAt} />. Deliver by <LocalTime value={load.deliveryBy} />.</>}>
      {shipper && open && cancelButton}
      {(open || load.status !== "OPEN") && <StatusBadge large live status={load.status} />}
    </PageHeader>
    {!draft && errors.length > 0 && <div className="mt-5 grid gap-3">{errors}</div>}

    {draft && shipper ? <LoadEditor key={load.updatedAt} load={load} phase={active === "save" || active === "publish" ? phase : "idle"} active={active === "publish" ? "publish" : "save"}
      onSubmit={submitDraft} notice={errors.length > 0 && errors} actions={<span className="mr-auto">{cancelButton}</span>} />
    : <div className="mt-6 flex flex-wrap items-stretch gap-5">
      {shipper ? bid ? <>
        <BidList bids={bids} selected={bid.id} onSelect={(next) => { setSelected(next); setActionError(""); }}
          title={hasMore ? `${offset + bids.length}+ bids` : offset + bids.length === 1 ? "1 bid" : `${offset + bids.length} bids`}>
          {(offset > 0 || hasMore) && <Pager unit="bids" offset={offset} count={bids.length} hasMore={hasMore} onChange={toPage} />}
        </BidList>
        <OffersPanel title={bid.carrierDisplayName} bid={bid} role={role} footer={footer(bid)} />
      </> : <div className="panel flex-1">{offset > 0 ? <EmptyState title="Nothing on this page" action={<Button variant="outline" onClick={() => toPage(0)}>First page</Button>}>The bids are on an earlier page.</EmptyState>
        : <EmptyState title="No bids yet" className="py-16">{open ? "Approved carriers can see this load now. Their offers appear here as they arrive." : "This load closed before any carrier bid on it."}</EmptyState>}</div>
      : <>
        <RoutePreview still={shown?.kept} className="flex-[1_1_23.75rem] lg:max-h-160" pickup={[load.pickupCity, load.pickupRegion, load.pickupLat, load.pickupLng]} delivery={[load.deliveryCity, load.deliveryRegion, load.deliveryLat, load.deliveryLng]} />
        {bid ? <OffersPanel title="Your bid" bid={bid} role={role} footer={footer(bid)} />
          : <section aria-label="Your bid" className="panel flex min-w-0 flex-[1.4_1_26rem] flex-col gap-5 self-start p-5 sm:p-7">
            <h2 className="text-[1.25rem] font-medium tracking-[-0.015em]">Your bid</h2>
            {open ? <OfferForm {...form} label="Your price for the whole load (USD)" submitLabel="Place bid" onOffer={(amountCents) => send("offer", `/loads/${id}/bids`, { amountCents })}
              note="The shipper can accept it or send a counteroffer. You take turns until one of you agrees." /> : <div role="alert"><Outcome title={closedTitle}>{closedReason} You can no longer bid on it.</Outcome></div>}
          </section>}
      </>}
    </div>}

    <ConfirmDialog open={cancelling} onOpenChange={setCancelling} destructive title="Cancel this load?" cancel="Keep the load" confirm="Cancel load"
      description={draft ? "The draft closes and can't be published. This can't be undone." : "Carriers can no longer bid, and open bids close. This can't be undone."}
      onConfirm={() => send("cancel", `/loads/${id}/cancel`)} />
  </>;
}
