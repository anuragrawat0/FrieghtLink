import type { ReactNode } from "react";
import { Skeleton } from "../../components/ui/skeleton";
import { cn } from "../../lib/utils";
import { formatRate } from "../bids/types";
import { BackLink, Loading } from "../ui/page";
import { Lane, ShortId } from "../ui/presentation";
import type { BillingDisplay, DetentionCharge, InvoiceDetail } from "./types";

/** What the shipment adds to an invoice: which offer set the rate, and when the freight was ready. */
export type Origin = { acceptedRevision: number; pickupReadyAt: string };

const stopName = { PICKUP: "Pickup", DELIVERY: "Delivery" };

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (seconds > 0 && minutes === 0) return "under a minute";
  return [minutes >= 60 && `${Math.floor(minutes / 60)} h`, (minutes % 60 > 0 || minutes < 60) && `${minutes % 60} min`].filter(Boolean).join(" ");
}

/** Waiting at the pickup only counts once the freight is ready. */
function dwell({ stop, arrivedAt, departedAt }: DetentionCharge, { pickupReadyAt }: Origin) {
  const [arrived, departed, ready] = [arrivedAt, departedAt, pickupReadyAt].map(Date.parse);
  const start = stop === "PICKUP" ? Math.max(arrived, ready) : arrived;
  return { start, end: departed, early: start > arrived, seconds: Math.max(0, Math.floor((departed - start) / 1000)) };
}

function basis(charge: DetentionCharge, origin: Origin) {
  if (charge.billableSeconds) return `${duration(charge.billableSeconds)} billable at ${formatRate(charge.hourlyRateCents).replace(/\.00$/, "")} per hour`;
  return `${duration(dwell(charge, origin).seconds)}, inside the free ${charge.freeMinutes / 60} hours`;
}

function DocumentFact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-0.5 font-medium [overflow-wrap:anywhere]">{children}</dd></div>;
}

/** What each stop cost, in the words of the invoice. */
const detentionLines = (invoice: InvoiceDetail, origin: Origin) =>
  invoice.detentionCharges.map((charge) => ({ item: `${stopName[charge.stop]} detention`, basis: basis(charge, origin), cents: charge.amountCents }));

/** The invoice in the space of a side panel, for the carrier, who has no invoice page. */
export function InvoiceSummary({ invoice, origin }: { invoice: InvoiceDetail; origin: Origin }) {
  const lines = [{ item: "Accepted rate", basis: `Offer ${origin.acceptedRevision}`, cents: invoice.linehaulCents }, ...detentionLines(invoice, origin)];
  return <section aria-labelledby="charges" className="panel p-6 tabular-nums">
    <h2 id="charges" className="text-md font-medium">Invoice</h2>
    <table className="mt-2 w-full border-separate border-spacing-0">
      <thead className="sr-only"><tr><th scope="col">Item</th><th scope="col">Amount</th></tr></thead>
      <tbody>{lines.map(({ item, basis: text, cents }) => <tr key={item} className="group/line *:border-b *:border-line-soft *:py-4 *:align-top *:font-normal last:*:border-b-0">
        <th scope="row" className="pr-4 text-left"><span className="font-medium">{item}</span><span className="mt-0.5 block text-sm text-ink-muted">{text}</span></th>
        <td className="text-right">{formatRate(cents)}</td>
      </tr>)}</tbody>
    </table>
    <div className="flex items-baseline justify-between gap-4 border-t border-ink pt-4.5"><span className="font-semibold">Total</span><span className="text-xl font-semibold">{formatRate(invoice.totalCents)}</span></div>
  </section>;
}

/** The paper itself: who it is between, what it charges for, and the total. */
export function BillingDocument({ title, id, badge, record, invoice, origin, facts, total }: {
  title: string; id: string; badge?: ReactNode; record: BillingDisplay; invoice: InvoiceDetail; origin: Origin;
  facts: readonly (readonly [label: string, value: ReactNode])[]; total: number;
}) {
  const lines = [
    { item: "Linehaul", basis: `Accepted rate, offer ${origin.acceptedRevision}`, cents: invoice.linehaulCents },
    ...detentionLines(invoice, origin),
  ];
  const side = "px-[clamp(1.5rem,3vw,2.5rem)]";
  const cell = "px-6 py-4.5 text-left font-normal group-last/line:border-b-0 border-b border-line-soft";
  return <article className="panel @container min-w-0 flex-[2_1_32.5rem] overflow-hidden tabular-nums">
    <div className={cn(side, "pt-[clamp(1.5rem,3vw,2.5rem)] pb-7")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-medium">{title} <span className="ml-1 text-[1.25rem] tracking-normal text-ink-muted"><ShortId id={id} /></span></h1>{badge}
      </div>
      <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-5">
        <DocumentFact label="Lane"><Lane lane={record} /></DocumentFact>
        <DocumentFact label="Load">{record.loadDescription}</DocumentFact>
        {facts.map(([label, value]) => <DocumentFact key={label} label={label}>{value}</DocumentFact>)}
      </dl>
    </div>
    <div className="px-[clamp(0rem,1vw,1rem)]">
      <table className="w-full border-separate border-spacing-0">
        <thead><tr className="text-left text-xs text-ink-muted *:border-b *:border-line *:px-6 *:py-3 *:font-medium">
          <th scope="col" className="@xl:w-[36%]">Item</th><th scope="col" className="@max-xl:hidden">Basis</th><th scope="col" className="text-right">Amount</th>
        </tr></thead>
        <tbody>{lines.map(({ item, basis: text, cents }) => <tr key={item} className="group/line">
          <th scope="row" className={cell}><span className="font-medium">{item}</span><span className="mt-0.5 block text-sm text-ink-muted @xl:hidden">{text}</span></th>
          <td className={cn(cell, "text-ink-muted @max-xl:hidden")}>{text}</td>
          <td className={cn(cell, "text-right")}>{formatRate(cents)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className={cn(side, "mt-2 flex items-baseline justify-between gap-4 border-t border-ink pt-6 pb-9")}>
      <span className="text-[1.0625rem] font-semibold">Total</span><span className="text-2xl font-semibold">{formatRate(total)}</span>
    </div>
  </article>;
}

const clock = (time: number) => new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const dated = (time: number) => new Date(time).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Legend({ className, children }: { className: string; children: string }) {
  return <span className="flex items-center gap-1.75"><span aria-hidden="true" className={cn("size-2.5 rounded-[3px]", className)} />{children}</span>;
}

/** Both bars share one scale, which always has room for the free time. */
export function StopTimes({ invoice, origin }: { invoice: InvoiceDetail; origin: Origin }) {
  const stops = invoice.detentionCharges.map((charge) => ({ charge, ...dwell(charge, origin) }));
  const scale = Math.max(...stops.map(({ charge, seconds }) => Math.max(seconds, charge.freeMinutes * 60)));
  const early = stops.find((stop) => stop.early);
  return <section aria-labelledby="stops" className="panel p-6 tabular-nums">
    <h2 id="stops" className="text-md font-medium">Time at each stop</h2>
    <div className="mt-4.5 grid gap-6">{stops.map(({ charge, start, end, seconds }) => {
      const free = Math.min(seconds, charge.freeMinutes * 60);
      const sameDay = new Date(start).toDateString() === new Date(end).toDateString();
      const write = sameDay ? clock : dated;
      return <div key={charge.stop}>
        <div className="flex justify-between gap-4"><span className="font-medium">{stopName[charge.stop]}, {charge.stop === "PICKUP" ? invoice.pickupCity : invoice.deliveryCity}</span><span className="font-semibold">{formatRate(charge.amountCents)}</span></div>
        <p className="text-sm text-ink-muted">{end < start ? `Left at ${dated(end)}, before the load was ready` : `${write(start)} to ${write(end)}, ${duration(seconds)}`}</p>
        <div aria-hidden="true" className="mt-3 flex h-3 gap-0.75 overflow-hidden rounded-[4px] bg-sunken">
          <div className="bg-today" style={{ width: `${free / scale * 100}%` }} />
          {seconds > free && <div className="bg-cobalt" style={{ width: `${(seconds - free) / scale * 100}%` }} />}
        </div>
      </div>;
    })}</div>
    <div className="mt-5 flex gap-5 text-xs text-ink-muted"><Legend className="bg-today">Free</Legend><Legend className="bg-cobalt">Billable</Legend></div>
    {early && early.end >= early.start && <p className="mt-4 text-sm text-ink-muted">The truck reached {invoice.pickupCity} at {clock(Date.parse(early.charge.arrivedAt))}. The clock started at {clock(early.start)}, when the load was ready.</p>}
  </section>;
}

/** The green check that ends a payment, with what it means for the reader. */
export function Settled({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <>
    <svg viewBox="0 0 44 44" className="size-11" fill="none" aria-hidden="true"><circle cx="22" cy="22" r="22" className="fill-good-soft" /><path d="M13.5 22.5l6 6 11-12" className="stroke-good" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
    <h2 className="mt-3.5 text-md font-medium">{title}</h2>
    <p className="mt-1.5 text-sm text-ink-muted">{children}</p>
  </>;
}

export function DocumentLayout({ back, document, children }: { back: { href: string; label: string }; document: ReactNode; children: ReactNode }) {
  return <>
    <BackLink href={back.href}>{back.label}</BackLink>
    <div className="mt-4 flex flex-wrap items-start gap-5">{document}<div className="grid min-w-0 flex-[1_1_20rem] gap-5">{children}</div></div>
  </>;
}

export function DocumentSkeleton() {
  return <Loading label="Loading…">
    <Skeleton className="h-5 w-24" />
    <div className="mt-4 flex flex-wrap items-start gap-5"><Skeleton className="h-130 flex-[2_1_32.5rem] rounded-xl" />
      <div className="grid flex-[1_1_20rem] gap-5"><Skeleton className="h-44 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div></div>
  </Loading>;
}
