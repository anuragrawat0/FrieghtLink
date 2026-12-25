"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { apiFetch, type ApiResult } from "../../lib/api";
import { know } from "../../lib/kept";
import type { Bid } from "../bids/types";
import { LiveMap } from "../shipments/LiveMap";
import { readCheckpoints } from "../shipments/read-checkpoints";
import { shipmentStatus, type Checkpoint, type Shipment, type ShipmentDetail, type ShipmentRole } from "../shipments/types";
import { useShipmentRoom } from "../shipments/use-shipment-room";
import { EmptyState, Loading } from "../ui/page";
import { LocalTime, StatusBadge } from "../ui/presentation";
import { useKeptQuery, type Source } from "../ui/use-kept-query";

/** The first 100 rows of a list. `count` reads "100+" when there are more. */
export async function readAll<T>(path: `/${string}`, signal: AbortSignal) {
  const { data, meta }: ApiResult<T[]> = await apiFetch<T[]>(`${path}${path.includes("?") ? "&" : "?"}limit=100`, { signal });
  const more = meta?.hasMore ?? false;
  return { rows: data, more, count: `${data.length}${more ? "+" : ""}` };
}
export type Rows<T> = Awaited<ReturnType<typeof readAll<T>>>;

export function StatStrip({ children }: { children: ReactNode }) {
  return <section aria-label="Totals" className="panel @container mt-6 overflow-hidden">
    <div className="grid @md:grid-cols-2 @4xl:grid-cols-[repeat(4,minmax(min-content,1fr))]">{children}</div>
  </section>;
}

export function Stat({ label, value, children }: { label: string; value: ReactNode; children: ReactNode }) {
  return <div className="px-6 py-5.5 shadow-[1px_0_0_var(--line-soft),0_1px_0_var(--line-soft)]">
    <p className="text-sm text-ink-muted">{label}</p>
    <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    <p className="mt-1.5 text-sm text-ink-muted">{children}</p>
  </div>;
}

export type AttentionItem = { key: string; icon: LucideIcon; title: ReactNode; detail: ReactNode; action: string; href: string; primary?: boolean };

export function Attention({ items, empty }: { items: AttentionItem[]; empty: string }) {
  return <section className="panel flex min-w-0 flex-[1.6_1_30rem] flex-col">
    <h2 className="px-6 pt-5.5 pb-4.5 text-md font-medium">Needs your attention</h2>
    {items.length ? <ul>{items.map(({ key, icon: Icon, title, detail, action, href, primary }) => <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line-soft px-6 py-4.5">
      <span aria-hidden="true" className="grid size-10.5 shrink-0 place-items-center rounded-[10px] bg-cobalt-soft text-cobalt-deep"><Icon className="size-5" strokeWidth={1.9} /></span>
      <div className="min-w-0 flex-[1_1_13.75rem]"><p className="font-medium [overflow-wrap:anywhere]">{title}</p><p className="text-sm text-ink-muted [overflow-wrap:anywhere]">{detail}</p></div>
      <Button asChild variant={primary ? "default" : "outline"}><Link href={href}>{action}</Link></Button>
    </li>)}</ul> : <EmptyState title="Nothing is waiting on you" className="flex-1 content-center border-t border-line-soft">{empty}</EmptyState>}
  </section>;
}

/** The shipment that arrives next, or the first one on the list if none has an estimate. */
export function nextArrival(shipments: Shipment[]) {
  return shipments.reduce<Shipment | undefined>((next, shipment) =>
    !next || (shipment.currentEtaAt ?? "9") < (next.currentEtaAt ?? "9") ? shipment : next, undefined);
}

type Tile = { shipment: ShipmentDetail; checkpoints: Checkpoint[]; carrier?: string };
const tile = (role: ShipmentRole): Source<string, Tile> => ({ name: "tile", read: async (id, signal) => {
  const [{ data: shipment }, checkpoints] = await Promise.all([apiFetch<ShipmentDetail>(`/shipments/${id}`, { signal }), readCheckpoints(id, signal)]);
  const bid = role === "shipper" ? await know(`bid/${shipment.acceptedBidId}`, () => apiFetch<Bid>(`/bids/${shipment.acceptedBidId}`, { signal })) : undefined;
  return { shipment, checkpoints, carrier: bid?.carrierDisplayName };
} });
const tiles = { shipper: tile("shipper"), carrier: tile("carrier") };

function LiveShipment({ id, role, onUpdate }: { id: string; role: ShipmentRole; onUpdate: () => void }) {
  const { shown, blocked, refresh, retry } = useKeptQuery(tiles[role], id);
  // The totals beside this tile depend on the same shipment.
  const update = useCallback(() => { refresh(); onUpdate(); }, [refresh, onUpdate]);
  useShipmentRoom(id, refresh, update);

  if (blocked) return <EmptyState title="The live map did not load" className="flex-1 content-center" action={<Button variant="outline" onClick={retry}>Try again</Button>}>Your shipments are still listed under Shipments.</EmptyState>;
  if (!shown) return <Skeleton className="late min-h-70 flex-1 rounded-none" />;
  const { shipment, checkpoints, carrier } = shown.value;
  const { load, currentEtaAt, deliveryArrivedAt } = shipment;
  return <>
    <div className="relative min-h-50 flex-1"><LiveMap still shipment={shipment} checkpoints={checkpoints} /></div>
    <div className="relative px-6 pt-4.5 pb-5.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={`/${role}/shipments/${id}`} className="text-md font-medium outline-offset-[-2px] after:absolute after:inset-0 hover:text-cobalt-deep">{load.pickupCity} to {load.deliveryCity}</Link>
        <StatusBadge status={shipment.status} label={shipmentStatus[shipment.status]} />
      </div>
      <p className="mt-1 text-sm text-ink-muted">{carrier ?? load.description}{deliveryArrivedAt ? ", at the delivery" : currentEtaAt && <>, arriving <LocalTime short value={currentEtaAt} /></>}</p>
    </div>
  </>;
}

export function LiveTile({ shipment, role, onUpdate, empty }: { shipment?: Shipment; role: ShipmentRole; onUpdate: () => void; empty: string }) {
  return <section aria-label="Next arrival" className="panel flex min-w-0 flex-[1_1_21.25rem] flex-col overflow-hidden">
    {shipment ? <LiveShipment key={shipment.id} id={shipment.id} role={role} onUpdate={onUpdate} />
      : <EmptyState title="Nothing on the road" className="flex-1 content-center">{empty}</EmptyState>}
  </section>;
}

export function ListPanel({ title, href, link, children }: { title: string; href: string; link: string; children: ReactNode }) {
  return <section className="panel mt-5 overflow-hidden">
    <div className="flex items-center justify-between px-6 pt-5.5 pb-2.5">
      <h2 className="text-md font-medium">{title}</h2>
      <Link href={href} className="rounded-sm py-2 text-sm font-medium text-cobalt-deep hover:text-cobalt">{link}</Link>
    </div>
    {children}
  </section>;
}

export function OverviewSkeleton() {
  return <Loading label="Loading overview…">
    <Skeleton className="h-8 w-40" />
    <Skeleton className="mt-6 h-34 rounded-xl max-sm:h-80" />
    <div className="mt-5 flex flex-wrap gap-5"><Skeleton className="h-80 flex-[1.6_1_30rem] rounded-xl" /><Skeleton className="h-80 flex-[1_1_21.25rem] rounded-xl" /></div>
    <Skeleton className="mt-5 h-80 rounded-xl" />
  </Loading>;
}
