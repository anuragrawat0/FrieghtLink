"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import { LocalTime, ShortId, StatusBadge, Table } from "../ui/presentation";
import type { BillingDisplay, BillingRole, Invoice, InvoiceDetail, Payout } from "./types";

type BillingEvent = "invoice:updated" | "payment:updated" | "payout:created";
type ResourcePath = "/invoices" | "/payout-statements";
const displayHeaders = ["Shipper", "Carrier", "Lane"];

function useBillingRefresh(refresh: () => void, event: BillingEvent, invoiceId?: string, secondEvent?: BillingEvent) {
  useEffect(() => {
    const socket = connectSocket();
    function onUpdate(update: { invoiceId: string }) {
      if (!invoiceId || update.invoiceId === invoiceId.toLowerCase()) refresh();
    }
    socket.on("connect", refresh).on(event, onUpdate);
    if (secondEvent) socket.on(secondEvent, onUpdate);
    refresh();
    return () => {
      socket.off("connect", refresh).off(event, onUpdate);
      if (secondEvent) socket.off(secondEvent, onUpdate);
    };
  }, [event, invoiceId, refresh, secondEvent]);
}

function BillingList<T extends { id: string }>({ path, title, event, headers, empty, renderCells }: {
  path: ResourcePath; title: string; event: BillingEvent; headers: string[]; empty: string; renderCells: (row: T) => ReactNode;
}) {
  const pageSize = 20;
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ rows: T[]; hasMore: boolean }>();
  const [error, setError] = useState("");
  const { json } = useRequestScope();
  const refresh = useCallback(() => {
    json<T[]>(`${path}?limit=${pageSize}&offset=${offset}`, {
      onSuccess: ({ data, meta }) => { setPage({ rows: data, hasMore: meta?.hasMore ?? false }); setError(""); },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Could not load the list."),
    });
  }, [json, offset, path]);
  useBillingRefresh(refresh, event);

  function goTo(nextOffset: number) {
    setPage(undefined);
    setOffset(nextOffset);
  }

  return <>
    <h1>{title}</h1>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading…</p>}
    {page && (page.rows.length ? <Table label={title} headers={headers}>
      {page.rows.map((row) => <tr key={row.id}>{renderCells(row)}</tr>)}
    </Table> : <p className="empty">{empty}</p>)}
    <div className="actions">
      {offset > 0 && <button className="secondary" onClick={() => goTo(offset - pageSize)}>Previous page</button>}
      {page?.hasMore && <button className="secondary" onClick={() => goTo(offset + pageSize)}>Next page</button>}
    </div>
  </>;
}

function lane({ pickupCity, pickupRegion, deliveryCity, deliveryRegion }: BillingDisplay) {
  return `${pickupCity}, ${pickupRegion} → ${deliveryCity}, ${deliveryRegion}`;
}

function BillingDisplayCells({ record }: { record: BillingDisplay }) {
  return <>
    <td>{record.shipperDisplayName}</td>
    <td>{record.carrierDisplayName}</td>
    <td>{lane(record)}<div><small>{record.loadDescription}</small></div></td>
  </>;
}

function BillingDetailContext({ record }: { record: BillingDisplay }) {
  return <>
    <p>Billed to {record.shipperDisplayName} · Payable to {record.carrierDisplayName}</p>
    <dl>
      <dt>Lane</dt><dd>{lane(record)}</dd>
      <dt>Load</dt><dd>{record.loadDescription}</dd>
    </dl>
  </>;
}

export function InvoiceList({ role }: { role: BillingRole }) {
  return <BillingList<Invoice> title="Invoices" path="/invoices" event="invoice:updated"
    headers={["Invoice", ...displayHeaders, "Status", "Issued", ...(role === "carrier" ? [] : ["Total"])]}
    empty="No invoices on this page. Invoices appear after proof of delivery is recorded." renderCells={(invoice) => <>
    <td>{role === "shipper" ? <Link href={`/shipper/invoices/${invoice.id}`}>Invoice <ShortId id={invoice.id} /></Link>
      : <ShortId id={invoice.id} />}</td>
    <BillingDisplayCells record={invoice} />
    <td><StatusBadge status={invoice.status} /></td>
    <td><LocalTime value={invoice.issuedAt} /></td>
    {role !== "carrier" && <td className="number">{formatRate(invoice.totalCents)}</td>}
  </>} />;
}

export function PayoutList({ role }: { role: "carrier" | "admin" }) {
  return <BillingList<Payout> title="Payout statements" path="/payout-statements" event="payout:created"
    headers={["Statement", ...displayHeaders, "Amount", "Created"]}
    empty="No payout statements on this page. Statements appear after an invoice is paid." renderCells={(payout) => <>
    <td>{role === "carrier" ? <Link href={`/carrier/payout-statements/${payout.id}`}>Statement <ShortId id={payout.id} /></Link>
      : <ShortId id={payout.id} />}</td>
    <BillingDisplayCells record={payout} />
    <td className="number">{formatRate(payout.amountCents)}</td>
    <td><LocalTime value={payout.createdAt} /></td>
  </>} />;
}

export function DetentionLines({ invoice }: { invoice: InvoiceDetail }) {
  if (!invoice.detentionCharges.length) return <p className="empty">No detention charges recorded.</p>;
  return <ul className="card-list">{invoice.detentionCharges.map((charge) => <li key={charge.stop}>
    {charge.stop === "PICKUP" ? "Pickup" : "Delivery"} detention · {formatRate(charge.amountCents)}
    {" · "}{charge.billableSeconds} billable seconds
  </li>)}</ul>;
}

export function ShipperInvoice({ invoiceId, checkout }: { invoiceId: string; checkout?: string }) {
  const [invoice, setInvoice] = useState<InvoiceDetail>();
  const [error, setError] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [paying, setPaying] = useState(false);
  const { json } = useRequestScope();
  const { json: write } = useRequestScope();
  const { json: checkReturn } = useRequestScope();
  const checkedReturn = useRef(false);
  const path = `/invoices/${invoiceId}` as const;
  const refresh = useCallback(() => {
    json<InvoiceDetail>(path, {
      onSuccess: ({ data }) => { setInvoice(data); setError(""); },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Could not load the invoice."),
    });
  }, [json, path]);
  useBillingRefresh(refresh, "invoice:updated", invoiceId, "payment:updated");

  const awaitingPayment = invoice?.status === "ISSUED" && invoice.latestPayment?.status === "PENDING";
  useEffect(() => {
    if (checkout !== "success" || !awaitingPayment || checkedReturn.current) return;
    checkedReturn.current = true;
    checkReturn(`${path}/checkout`, { init: { method: "POST" }, onSuccess: refresh, onError: refresh });
  }, [awaitingPayment, checkout, checkReturn, path, refresh]);

  function pay() {
    setPaying(true);
    setCheckoutError("");
    write<{ checkoutUrl: string }>(`${path}/checkout`, {
      init: { method: "POST" },
      onSuccess: ({ data }) => window.location.assign(data.checkoutUrl),
      onError: (failure) => {
        setCheckoutError(failure instanceof Error ? failure.message : "Could not start Stripe Checkout.");
        setPaying(false);
        refresh();
      },
    });
  }

  return <>
    {invoice && <nav className="context-nav" aria-label="Invoice"><Link href={`/shipper/shipments/${invoice.shipmentId}`}>Shipment</Link></nav>}
    <h1>Invoice</h1>
    {error && <p role="alert">{error}</p>}
    {!invoice && !error && <p role="status">Loading invoice…</p>}
    {invoice && <section className="card" aria-busy={paying}>
      <BillingDetailContext record={invoice} />
      <dl>
        <dt>Status</dt><dd><StatusBadge status={invoice.status} live /></dd>
        <dt>Payment</dt><dd>{invoice.latestPayment ? <StatusBadge status={invoice.latestPayment.status} /> : "No payment attempt"}</dd>
        <dt>Linehaul</dt><dd>{formatRate(invoice.linehaulCents)}</dd>
        <dt>Total</dt><dd><strong>{formatRate(invoice.totalCents)}</strong></dd>
        {invoice.paidAt && <><dt>Paid at</dt><dd><LocalTime value={invoice.paidAt} /></dd></>}
      </dl>
      <h2>Detention charges</h2>
      <DetentionLines invoice={invoice} />
      {invoice.status === "ISSUED" && <>
        {checkout === "success" && <p role="status">Waiting for payment confirmation from Stripe.</p>}
        {checkout === "cancelled" && <p role="status">Checkout was cancelled.</p>}
        <button type="button" disabled={paying} onClick={pay}>{paying ? "Opening Stripe…" : "Pay with Stripe"}</button>
      </>}
      {checkoutError && invoice.status === "ISSUED" && <p role="alert">{checkoutError}</p>}
    </section>}
  </>;
}

export function CarrierPayout({ statementId }: { statementId: string }) {
  const [payout, setPayout] = useState<Payout>();
  const [error, setError] = useState("");
  const { json } = useRequestScope();
  const refresh = useCallback(() => {
    json<Payout>(`/payout-statements/${statementId}`, {
      onSuccess: ({ data }) => { setPayout(data); setError(""); },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Could not load the payout statement."),
    });
  }, [json, statementId]);
  useBillingRefresh(refresh, "payout:created");

  return <>
    <h1>Payout statement</h1>
    {error && <p role="alert">{error}</p>}
    {!payout && !error && <p role="status">Loading payout statement…</p>}
    {payout && <section className="card" aria-label="Statement details">
      <BillingDetailContext record={payout} />
      <dl>
        <dt>Invoice</dt><dd><ShortId id={payout.invoiceId} /></dd>
        <dt>Amount</dt><dd><strong>{formatRate(payout.amountCents)}</strong></dd>
        <dt>Created</dt><dd><LocalTime value={payout.createdAt} /></dd>
      </dl>
    </section>}
  </>;
}
