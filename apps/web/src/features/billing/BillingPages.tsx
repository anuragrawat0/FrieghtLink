"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import type { BillingRole, Invoice, InvoiceDetail, Payout } from "./types";

type BillingEvent = "invoice:updated" | "payment:updated" | "payout:created";
type ResourcePath = "/invoices" | "/payout-statements";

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

function BillingList<T extends { id: string }>({ role, path, title, event, renderRow }: {
  role: BillingRole; path: ResourcePath; title: string; event: BillingEvent; renderRow: (row: T) => ReactNode;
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
    <nav><Link href={`/${role}`}>Home</Link>{role !== "shipper" && <> · <Link href={`/${role}${path === "/invoices" ? "/payout-statements" : "/invoices"}`}>
      {path === "/invoices" ? "Payout statements" : "Invoices"}
    </Link></>}</nav>
    <h1>{title}</h1>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading…</p>}
    {page && (page.rows.length ? <ul>{page.rows.map((row) => <li key={row.id}>{renderRow(row)}</li>)}</ul> : <p>No records on this page.</p>)}
    {offset > 0 && <button onClick={() => goTo(offset - pageSize)}>Previous page</button>}{" "}
    {page?.hasMore && <button onClick={() => goTo(offset + pageSize)}>Next page</button>}
  </>;
}

export function InvoiceList({ role }: { role: BillingRole }) {
  return <BillingList<Invoice> role={role} title="Invoices" path="/invoices" event="invoice:updated" renderRow={(invoice) => <>
    {role === "shipper" ? <Link href={`/shipper/invoices/${invoice.id}`}>Invoice {invoice.id}</Link>
      : <>Invoice {invoice.id}</>}
    {" · "}{invoice.status === "PAID" ? "Paid" : "Issued"}
    {role !== "carrier" && <> · {formatRate(invoice.totalCents)}</>}
  </>} />;
}

export function PayoutList({ role }: { role: "carrier" | "admin" }) {
  return <BillingList<Payout> role={role} title="Payout statements" path="/payout-statements" event="payout:created" renderRow={(payout) => <>
    {role === "carrier" ? <Link href={`/carrier/payout-statements/${payout.id}`}>Statement {payout.id}</Link>
      : <>Statement {payout.id} · Carrier {payout.carrierProfileId}</>}
    {" · "}{formatRate(payout.amountCents)}{" · "}<DateValue value={payout.createdAt} />
  </>} />;
}

function DateValue({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>;
}

export function DetentionLines({ invoice }: { invoice: InvoiceDetail }) {
  return <ul>{invoice.detentionCharges.map((charge) => <li key={charge.stop}>
    {charge.stop === "PICKUP" ? "Pickup" : "Delivery"} detention · {formatRate(charge.amountCents)}
    {" · "}{charge.billableSeconds} billable seconds
  </li>)}</ul>;
}

const paymentLabels = { PENDING: "Pending", SUCCEEDED: "Succeeded", FAILED: "Failed" };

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
    <nav><Link href="/shipper/invoices">Invoices</Link>{invoice && <> · <Link href={`/shipper/shipments/${invoice.shipmentId}`}>Shipment</Link></>}</nav>
    <h1>Invoice</h1>
    {error && <p role="alert">{error}</p>}
    {!invoice && !error && <p role="status">Loading invoice…</p>}
    {invoice && <>
      <dl>
        <dt>Status</dt><dd role="status">{invoice.status === "PAID" ? "Paid" : "Issued"}</dd>
        <dt>Payment</dt><dd>{invoice.latestPayment ? paymentLabels[invoice.latestPayment.status] : "No payment attempt"}</dd>
        <dt>Linehaul</dt><dd>{formatRate(invoice.linehaulCents)}</dd>
        <dt>Total</dt><dd>{formatRate(invoice.totalCents)}</dd>
        {invoice.paidAt && <><dt>Paid at</dt><dd><DateValue value={invoice.paidAt} /></dd></>}
      </dl>
      <h2>Detention charges</h2>
      <DetentionLines invoice={invoice} />
      {invoice.status === "ISSUED" && <>
        {checkout === "success" && <p role="status">Waiting for payment confirmation from Stripe.</p>}
        {checkout === "cancelled" && <p role="status">Checkout was cancelled.</p>}
        <button type="button" disabled={paying} onClick={pay}>Pay with Stripe</button>
      </>}
      {checkoutError && invoice.status === "ISSUED" && <p role="alert">{checkoutError}</p>}
    </>}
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
    <nav><Link href="/carrier/payout-statements">Payout statements</Link> · <Link href="/carrier/invoices">Invoices</Link></nav>
    <h1>Payout statement</h1>
    {error && <p role="alert">{error}</p>}
    {!payout && !error && <p role="status">Loading payout statement…</p>}
    {payout && <dl>
      <dt>Invoice</dt><dd>{payout.invoiceId}</dd>
      <dt>Amount</dt><dd>{formatRate(payout.amountCents)}</dd>
      <dt>Created</dt><dd><DateValue value={payout.createdAt} /></dd>
    </dl>}
  </>;
}
