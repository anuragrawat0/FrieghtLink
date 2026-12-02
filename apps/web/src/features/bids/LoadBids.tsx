"use client";

import { useCallback, useState, type FormEvent } from "react";
import { apiFetch } from "../../lib/api";
import { useRequestScope } from "../../lib/use-request-scope";
import type { Load } from "../loads/LoadForm";
import { formatRate, type Bid, type BidDetail, type BidRole } from "./types";
import { useBidUpdates } from "./use-bid-updates";
import { StatusBadge } from "../ui/presentation";

const pageSize = 20;

function OfferForm({ busy, onOffer, label }: { busy: boolean; onOffer: (amountCents: number) => void; label: string }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dollars = Number(new FormData(event.currentTarget).get("amount"));
    onOffer(Math.round(dollars * 100));
  }

  return <form className="actions" aria-busy={busy} onSubmit={submit}>
    <label>Offer (USD) <input name="amount" type="number" min="0.50" max="900000.00" step="0.01" disabled={busy} required /></label>
    <button className={label === "Place bid" ? undefined : "secondary"} disabled={busy}>{label}</button>
  </form>;
}

export function LoadBids({ load, role, onChange }: { load: Load; role: BidRole; onChange: () => void }) {
  const [rows, setRows] = useState<Bid[]>();
  const [myBid, setMyBid] = useState<BidDetail | null>(null);
  const [agreedBids, setAgreedBids] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [readError, setReadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const { run, cancel } = useRequestScope();
  const { json: write } = useRequestScope();
  const { id, status } = load;

  const refresh = useCallback(() => {
    run(async (signal) => {
      if (role === "shipper") {
        const { data, meta } = await apiFetch<Bid[]>(`/loads/${id}/bids?limit=${pageSize}&offset=${offset}`, { signal });
        const details = await Promise.all(data
          .filter((bid) => bid.status === "ACTIVE" && bid.currentRevision >= 3 && bid.currentOffer.authorRole === "CARRIER")
          .map(async (bid) => (await apiFetch<BidDetail>(`/bids/${bid.id}`, { signal })).data));
        const agreed = details.filter((bid) => {
          const previous = bid.offers.at(-2);
          return bid.currentOffer.authorRole === "CARRIER" && previous?.authorRole === "SHIPPER"
            && previous.amountCents === bid.currentOffer.amountCents;
        }).map((bid) => bid.id + "/" + bid.currentRevision);
        return { data, hasMore: meta?.hasMore ?? false, detail: null, agreed };
      }
      const { data } = await apiFetch<Bid[]>(`/bids?loadId=${id}&limit=1`, { signal });
      const detail = data[0] ? (await apiFetch<BidDetail>(`/bids/${data[0].id}`, { signal })).data : null;
      return { data, hasMore: false, detail, agreed: [] };
    }, {
      onSuccess: ({ data, hasMore, detail, agreed }) => {
        setRows(data);
        setHasMore(hasMore);
        setMyBid(detail);
        setAgreedBids(agreed);
        setReadError("");
      },
      onError: (error) => setReadError(error instanceof Error ? error.message : "Could not load bids."),
    });
  }, [id, offset, role, run]);
  useBidUpdates(refresh, cancel, id);

  function submit(path: `/${string}`, body: { amountCents?: number; expectedRevision?: number }) {
    setBusy(true);
    setActionError("");
    write(path, {
      init: { method: "POST", body: JSON.stringify(body) },
      onSuccess: () => { refresh(); onChange(); },
      onError: (error) => {
        setActionError(error instanceof Error ? error.message : "Could not update the bid.");
        refresh();
        onChange();
      },
      onSettled: () => setBusy(false),
    });
  }

  function counter(bid: Bid, amountCents: number) {
    submit(`/bids/${bid.id}/offers`, { amountCents, expectedRevision: bid.currentRevision });
  }

  function goTo(nextOffset: number) {
    setRows(undefined);
    setOffset(nextOffset);
  }

  return <section className="card" aria-busy={busy}>
    <h2>{role === "shipper" ? "Bids" : "Your bid"}</h2>
    {readError && <p role="alert">{readError}</p>}
    {actionError && <p role="alert">{actionError}</p>}
    {busy && <p role="status">Updating the bid…</p>}
    {!rows && !readError && <p role="status">Loading bids…</p>}
    {rows && role === "shipper" && <>
      {rows.length ? <ul className="card-list">{rows.map((bid) => <li key={bid.id}>
        <h3>{bid.carrierDisplayName}</h3>
        <p><StatusBadge status={bid.status} /> · Current offer {formatRate(bid.currentOffer.amountCents)} · Revision {bid.currentRevision}
          {bid.currentOffer.authorRole === "SHIPPER" ? " (your offer)" : " (carrier offer)"}</p>
        {bid.status === "ACTIVE" && status === "OPEN" && bid.currentOffer.authorRole === "CARRIER" &&
          <div key={bid.currentRevision}>
            <OfferForm busy={busy} label="Send counter-offer" onOffer={(amount) => counter(bid, amount)} />
            <button type="button" disabled={busy} onClick={() => submit(`/bids/${bid.id}/accept`, {
              expectedRevision: bid.currentRevision,
            })}>{agreedBids.includes(bid.id + "/" + bid.currentRevision) ? <strong>Carrier agreed — Accept</strong> : "Accept bid"}</button>
          </div>}
      </li>)}</ul> : <p className="empty">No bids on this page.</p>}
      <div className="actions">
        {offset > 0 && <button className="secondary" onClick={() => goTo(offset - pageSize)}>Previous bids</button>}
        {hasMore && <button className="secondary" onClick={() => goTo(offset + pageSize)}>Next bids</button>}
      </div>
    </>}
    {rows && role === "carrier" && (myBid ? <>
      <p><StatusBadge status={myBid.status} label={myBid.status} /> · Current offer {formatRate(myBid.currentOffer.amountCents)}</p>
      <h3>Offer history</h3>
      <ol>{myBid.offers.map((offer) => <li key={offer.revision}>
        {offer.authorRole === "CARRIER" ? "You" : "Shipper"} offered {formatRate(offer.amountCents)}
      </li>)}</ol>
      {myBid.status === "ACTIVE" && status === "OPEN" && myBid.currentOffer.authorRole === "SHIPPER" &&
        <div key={myBid.currentRevision}>
          <button type="button" disabled={busy} onClick={() => counter(myBid, myBid.currentOffer.amountCents)}>
            Agree to {formatRate(myBid.currentOffer.amountCents)}
          </button>
          <p>The shipper will confirm the booking.</p>
          <OfferForm busy={busy} label="Send counter-offer" onOffer={(amount) => counter(myBid, amount)} />
        </div>}
    </> : status === "OPEN"
      ? <OfferForm busy={busy} label="Place bid" onOffer={(amountCents) => submit(`/loads/${id}/bids`, { amountCents })} />
      : <p className="empty">You have no bid on this load.</p>)}
  </section>;
}
