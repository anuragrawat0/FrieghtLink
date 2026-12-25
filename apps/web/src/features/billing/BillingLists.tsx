"use client";

import Link from "next/link";
import { useCallback } from "react";
import { Button } from "../../components/ui/button";
import { apiFetch } from "../../lib/api";
import { formatRate } from "../bids/types";
import { RowTitle, type Column } from "../ui/list-table";
import { EmptyState, PageHeader, pageSize } from "../ui/page";
import { PagedList } from "../ui/paged-list";
import { Lane, LocalTime, ShortId, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { usePagedList, type ListQuery } from "../ui/use-live-refresh";
import type { BillingDisplay, BillingRole, Invoice, InvoiceStatus, Payout } from "./types";

const invoiceEvents = ["invoice:updated"];
const payoutEvents = ["payout:created"];
const filters = [["", "All"], ["ISSUED", "Issued"], ["PAID", "Paid"]] as const;

type BillingRow = BillingDisplay & { id: string };

function title(row: BillingRow, href?: string) {
  return <RowTitle href={href} title={<Lane lane={row} />} detail={<><ShortId id={row.id} /><span className="ml-2.5">{row.loadDescription}</span></>} />;
}
/** Everyone sees the other party. An admin sees both. */
function parties<T extends BillingRow>(role: BillingRole): Column<T>[] {
  const width = role === "admin" ? "w-[14%]" : "w-[18%]";
  return [
    ...(role === "shipper" ? [] : [{ header: "Shipper", className: width, cell: (row: T) => row.shipperDisplayName }]),
    ...(role === "carrier" ? [] : [{ header: "Carrier", className: width, cell: (row: T) => row.carrierDisplayName }]),
  ];
}
const amount = (cents: number) => <span className="font-medium">{formatRate(cents)}</span>;

// A carrier follows an invoice through its shipment. Only the shipper has an invoice page.
const invoiceHref: Record<BillingRole, (invoice: Invoice) => string | undefined> = {
  shipper: ({ id }) => `/shipper/invoices/${id}`, carrier: ({ shipmentId }) => `/carrier/shipments/${shipmentId}`, admin: () => undefined,
};
const invoiceColumns = (role: BillingRole): Column<Invoice>[] => [
  { header: "Load", className: "w-[36%]", cell: (invoice) => title(invoice, invoiceHref[role](invoice)) },
  ...parties<Invoice>(role),
  { header: "Issued", className: "w-[17%]", cell: ({ issuedAt }) => <LocalTime value={issuedAt} /> },
  { header: "Total", className: "w-[13%]", align: "right", cell: ({ totalCents }) => amount(totalCents) },
  { header: "Status", beside: true, cell: ({ status }) => <StatusBadge quiet status={status} /> },
];
const invoicesFor = { shipper: invoiceColumns("shipper"), carrier: invoiceColumns("carrier"), admin: invoiceColumns("admin") };

const payoutColumns = (role: "carrier" | "admin"): Column<Payout>[] => [
  { header: "Load", className: "w-[42%]", cell: (payout) => title(payout, role === "carrier" ? `/carrier/payout-statements/${payout.id}` : undefined) },
  ...parties<Payout>(role),
  { header: "Recorded", className: "w-[18%]", cell: ({ createdAt }) => <LocalTime value={createdAt} /> },
  { header: "Amount", align: "right", beside: true, cell: ({ amountCents }) => amount(amountCents) },
];
const payoutsFor = { carrier: payoutColumns("carrier"), admin: payoutColumns("admin") };

const noInvoices: Record<BillingRole, readonly [text: string, href: string, action: string]> = {
  shipper: ["An invoice is issued as soon as a carrier uploads proof of delivery.", "/shipper/shipments", "See your shipments"],
  carrier: ["An invoice goes to the shipper as soon as you upload proof of delivery.", "/carrier/shipments", "See your shipments"],
  admin: ["An invoice is issued as soon as a carrier uploads proof of delivery.", "/admin/analytics", "See analytics"],
};

function NextAction({ href, children }: { href: string; children: string }) {
  return <Button asChild variant="outline"><Link href={href}>{children}</Link></Button>;
}

export function InvoicesPage({ role }: { role: BillingRole }) {
  const read = useCallback(async ({ filter, offset }: ListQuery<InvoiceStatus | "">, signal: AbortSignal) => {
    const { data, meta } = await apiFetch<Invoice[]>(`/invoices?limit=${pageSize}&offset=${offset}${filter ? `&status=${filter}` : ""}`, { signal });
    return { rows: data, hasMore: meta?.hasMore ?? false };
  }, []);
  const list = usePagedList<Invoice, InvoiceStatus | "">("", read, invoiceEvents);
  const [text, href, action] = noInvoices[role];

  return <>
    <PageHeader title="Invoices" />
    <Segmented label="Status" className="mt-6" options={filters} value={list.asked.filter} onChange={list.select} />
    <div className="mt-4">
      <PagedList list={list} label="Invoices" unit="invoices" all="" columns={invoicesFor[role]} opens={role !== "admin"}
        empty={<EmptyState title="No invoices yet" action={<NextAction href={href}>{action}</NextAction>}>{text}</EmptyState>} />
    </div>
  </>;
}

export function PayoutsPage({ role }: { role: "carrier" | "admin" }) {
  const read = useCallback(async ({ offset }: ListQuery<"">, signal: AbortSignal) => {
    const { data, meta } = await apiFetch<Payout[]>(`/payout-statements?limit=${pageSize}&offset=${offset}`, { signal });
    return { rows: data, hasMore: meta?.hasMore ?? false };
  }, []);
  const list = usePagedList<Payout, "">("", read, payoutEvents);

  return <>
    <PageHeader title="Payouts" description="One statement for every paid invoice. They are records, not bank transfers." />
    <div className="mt-6">
      <PagedList list={list} label="Payouts" unit="payouts" all="" columns={payoutsFor[role]} opens={role === "carrier"}
        empty={<EmptyState title="No payouts yet" action={<NextAction href={`/${role}/invoices`}>See invoices</NextAction>}>A statement is created the moment a shipper pays an invoice.</EmptyState>} />
    </div>
  </>;
}
