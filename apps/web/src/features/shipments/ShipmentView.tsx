"use client";

import { Check, Copy } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Skeleton } from "../../components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../components/ui/tooltip";
import { cn } from "../../lib/utils";
import { formatRate } from "../bids/types";
import { Lane, LocalTime, ShortId, StatusBadge } from "../ui/presentation";
import { deadlineMargin, journey } from "./journey";
import { ShipmentTimeline, type PlaceName } from "./ShipmentTimeline";
import { shipmentStatus, type Checkpoint, type ShipmentDetail } from "./types";

const ShipmentMap = dynamic(() => import("./ShipmentMap"), { ssr: false, loading: () => <Skeleton className="absolute inset-0 rounded-none" /> });

// The columns size themselves from the space they get, not from the window, so the view also fits inside the landing page.
const columns = "mt-6 flex flex-wrap items-stretch gap-5";
const wide = "min-w-0 flex-[2_1_32.5rem]";
const narrow = "flex min-w-0 flex-[1_1_21.25rem] flex-col gap-5";
const mapBox = "relative aspect-[1000/760] flex-auto sm:min-h-85";

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-0.5 font-medium">{children}</dd></div>;
}

function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1_500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return <button type="button" onClick={() => navigator.clipboard.writeText(id).then(() => setCopied(true), () => {})}
    className="flex items-center gap-1.5 rounded-sm hover:text-cobalt-deep">
    <span className="sr-only">Copy shipment ID</span><ShortId id={id} /><Icon className={cn("size-3.5", copied ? "text-good" : "text-ink-muted")} aria-hidden="true" />
    <span role="status" className="sr-only">{copied ? "Copied" : ""}</span>
  </button>;
}

/** The arrival, how it compares with the deadline, and how far the truck still has to go. */
function Arrival({ shipment, checkpoints }: { shipment: ShipmentDetail; checkpoints: Checkpoint[] }) {
  const { load, currentEtaAt, deliveryArrivedAt, deliveredAt } = shipment;
  const [label, value] = deliveredAt ? ["Delivered", deliveredAt] : deliveryArrivedAt ? ["Arrived", deliveryArrivedAt]
    : currentEtaAt ? ["Estimated arrival", currentEtaAt] : ["Pickup ready", load.pickupReadyAt];
  const date = new Date(value);
  const today = date.toDateString() === new Date().toDateString();
  const margin = deadlineMargin(shipment);
  const { total, left, done, share } = journey(load, checkpoints, deliveryArrivedAt !== null);

  return <>
    <p className="text-sm text-ink-muted">{label}{!today && `, ${date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`}</p>
    <p className="text-2xl font-semibold"><time dateTime={value}>{date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time></p>
    <p className={cn("mt-1 text-sm font-medium", !margin ? "text-ink-muted" : margin.late ? "text-bad" : "text-good")}>
      {margin?.text ?? "The arrival estimate starts at pickup"}
    </p>
    <div aria-hidden="true" className="mt-5 h-2 overflow-hidden rounded-full bg-track">
      <div className="h-full rounded-full bg-cobalt transition-[translate] duration-700 ease-(--ease-travel) motion-reduce:transition-none" style={{ translate: `${(share - 1) * 100}%` }} />
    </div>
    <div className="mt-2 flex justify-between gap-4 text-xs text-ink-muted">
      <Tooltip>
        <TooltipTrigger className="rounded-sm underline decoration-line-strong decoration-dotted underline-offset-4">{done.toLocaleString()} of {total.toLocaleString()} km</TooltipTrigger>
        <TooltipContent side="bottom" align="start">Straight-line distance between the pickup, the latest recorded position and the delivery. Road distance is longer.</TooltipContent>
      </Tooltip>
      <span>{deliveredAt ? "Complete" : deliveryArrivedAt ? "At the dock" : `${left.toLocaleString()} km to go`}</span>
    </div>
  </>;
}

/** The tracking screen itself. It fetches nothing, so the landing page can run it on sample data. */
export function ShipmentView({ shipment, checkpoints, back, facts, children, notice, placeName }: {
  shipment: ShipmentDetail; checkpoints: Checkpoint[]; 
  /** Left out for sample data, where the label says so instead. */
  back?: { href: string; label: string }; facts?: ReactNode; children?: ReactNode; notice?: ReactNode;
  placeName?: PlaceName;
}) {
  const { load } = shipment;
  const [Title, Subtitle] = back ? ["h1", "h2"] as const : ["h3", "h4"] as const;
  const trail = checkpoints.flatMap(({ latitude, longitude }): [number, number][] => latitude === null || longitude === null ? [] : [[latitude, longitude]]);

  return <div className="tabular-nums">
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back ? <Link href={back.href} className="rounded-sm text-sm font-medium text-cobalt-deep hover:text-cobalt">{back.label}</Link>
          : <p className="text-sm font-medium text-ink-muted">Sample shipment</p>}
        <Title className="mt-1.5 text-xl font-semibold"><Lane lane={load} /></Title>
        <p className="mt-1.5 text-ink-muted [overflow-wrap:anywhere]">{load.description}</p>
      </div>
      <StatusBadge large live status={shipment.status} label={shipmentStatus[shipment.status]} />
    </header>
    {notice}

    <div className={columns}>
      <section aria-label="Live map" className={cn("panel flex flex-col overflow-hidden", wide)}>
        <div className={mapBox}>
          <ShipmentMap className="absolute inset-0" pickup={[load.pickupLat, load.pickupLng]} delivery={[load.deliveryLat, load.deliveryLng]}
            trail={trail} arrived={shipment.deliveryArrivedAt !== null} labels={{ pickup: load.pickupCity, delivery: load.deliveryCity }} />
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-4 px-6 py-5">
          <Fact label="Pickup ready"><LocalTime value={load.pickupReadyAt} /></Fact>
          <Fact label="Deliver by"><LocalTime value={load.deliveryBy} /></Fact>
          <Fact label="Accepted rate">{formatRate(shipment.acceptedRateCents)}</Fact>
          <Fact label="Shipment"><CopyId id={shipment.id} /></Fact>
          {facts}
        </dl>
      </section>

      <div className={narrow}>
        <section aria-label="Next action" className="panel p-6">
          <Arrival shipment={shipment} checkpoints={checkpoints} />
          {children && <div className="mt-6">{children}</div>}
        </section>
        <section aria-label="Timeline" className="panel flex-1 p-6">
          <Subtitle className="mb-4.5 text-[1rem] font-semibold tracking-[-0.01em]">Timeline</Subtitle>
          <ShipmentTimeline checkpoints={checkpoints} placeName={placeName} />
        </section>
      </div>
    </div>
  </div>;
}

export function ShipmentSkeleton() {
  return <div role="status">
    <span className="sr-only">Loading shipment…</span>
    <Skeleton className="h-5 w-28" /><Skeleton className="mt-2 h-8 w-96 max-w-full" /><Skeleton className="mt-2 h-5 w-56" />
    <div className={columns}>
      <div className={cn("panel flex flex-col overflow-hidden", wide)}>
        <div className={mapBox}><Skeleton className="absolute inset-0 rounded-none" /></div>
        <div className="flex flex-wrap gap-x-10 gap-y-4 px-6 py-5">{[24, 24, 20, 20].map((width, index) => <Skeleton key={index} className="h-10" style={{ width: `${width / 4}rem` }} />)}</div>
      </div>
      <div className={narrow}><Skeleton className="h-60 rounded-xl" /><Skeleton className="min-h-60 flex-1 rounded-xl" /></div>
    </div>
  </div>;
}
