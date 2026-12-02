"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../../lib/api";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { AssignmentSummary } from "../bids/AssignmentSummary";
import { LoadBids } from "../bids/LoadBids";
import { LoadForm, type Load, type LoadInput } from "./LoadForm";
import { LocalTime, StatusBadge, Table } from "../ui/presentation";

type LoadRole = "shipper" | "carrier";
const pageSize = 20;

export function LoadsPage({ role }: { role: LoadRole }) {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [loads, setLoads] = useState<Load[]>();
  const [hasMore, setHasMore] = useState(false);
  const [listError, setListError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [unpublishedDraft, setUnpublishedDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const { json: read, cancel } = useRequestScope();
  const { json: write } = useRequestScope();

  useEffect(() => {
    const socket = connectSocket();
    function refresh() {
      const status = role === "carrier" ? "&status=OPEN" : "";
      read<Load[]>(`/loads?limit=${pageSize}&offset=${offset}${status}`, {
        onSuccess: ({ data, meta }) => {
          setLoads(data);
          setHasMore(meta?.hasMore ?? false);
          setListError("");
        },
        onError: (error) => {
          setLoads(undefined);
          setListError(error instanceof ApiError && error.code === "CARRIER_NOT_APPROVED"
            ? "Your carrier profile must be approved before you can browse loads."
            : error instanceof Error ? error.message : "Could not load the list.");
        },
      });
    }
    socket.on("connect", refresh);
    socket.on("bid:updated", refresh);
    socket.on("load:assigned", refresh);
    if (role === "carrier") socket.on("carrier:verificationChanged", refresh);
    refresh();
    return () => {
      socket.off("connect", refresh);
      socket.off("bid:updated", refresh);
      socket.off("load:assigned", refresh);
      socket.off("carrier:verificationChanged", refresh);
      cancel();
    };
  }, [offset, role, read, cancel]);

  function create(input: LoadInput, publish: boolean) {
    setBusy(true);
    setSaveError("");
    setUnpublishedDraft(undefined);
    write<Load>("/loads", {
      init: { method: "POST", body: JSON.stringify(input) },
      onSuccess: ({ data }) => {
        if (!publish) {
          router.push(`/shipper/loads/${data.id}`);
          return;
        }
        write<Load>(`/loads/${data.id}/publish`, {
          init: { method: "POST" },
          onSuccess: () => router.push(`/shipper/loads/${data.id}`),
          onError: (error) => {
            setUnpublishedDraft(data.id);
            setSaveError(error instanceof Error ? error.message : "Could not publish the saved draft.");
          },
          onSettled: () => setBusy(false),
        });
      },
      onError: (error) => setSaveError(error instanceof Error ? error.message : "Could not create the load."),
      onSettled: () => setBusy(false),
    });
  }

  return <section>
    <h1>{role === "shipper" ? "Your loads" : "Open loads"}</h1>
    {listError && <p role="alert">{listError}</p>}
    {loads ? (loads.length ? <Table label="Loads" headers={["Load", "Pickup", "Delivery", "Status"]}>
      {loads.map((load) => <tr key={load.id}>
        <td><Link href={`/${role}/loads/${load.id}`}>{load.description}</Link></td>
        <td>{load.pickupCity}, {load.pickupRegion}</td>
        <td>{load.deliveryCity}, {load.deliveryRegion}</td>
        <td><StatusBadge status={load.status} /></td>
      </tr>)}
    </Table> : <p className="empty">{role === "shipper" ? "No loads on this page. Create a draft below to get started." : "No open loads on this page."}</p>) : !listError && <p role="status">Loading loads…</p>}
    <div className="actions">
      {offset > 0 && <button className="secondary" onClick={() => { setLoads(undefined); setOffset(offset - pageSize); }}>Previous</button>}
      {loads && hasMore && <button className="secondary" onClick={() => { setLoads(undefined); setOffset(offset + pageSize); }}>Next</button>}
    </div>
    {role === "shipper" && <>
      {saveError && <p role="alert">{saveError}</p>}
      {busy && <p role="status">Saving your load…</p>}
      {unpublishedDraft && <p><Link href={`/shipper/loads/${unpublishedDraft}`}>Open the saved draft</Link></p>}
      <LoadForm busy={busy} onSave={create} />
    </>}
  </section>;
}

export function LoadDetailPage({ role, id }: { role: LoadRole; id: string }) {
  const [load, setLoad] = useState<Load>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { json: read, cancel } = useRequestScope();
  const { json: write } = useRequestScope();

  const refresh = useCallback(() => {
    read<Load>(`/loads/${id}`, {
      onSuccess: ({ data }) => {
        setLoad(data);
        setError("");
      },
      onError: (error) => {
        setLoad(undefined);
        setError(error instanceof Error ? error.message : "Could not load the details.");
      },
    });
  }, [id, read]);

  useEffect(() => {
    const socket = connectSocket();
    function onBidUpdated(event: { loadId: string }) {
      if (event.loadId === id) refresh();
    }
    socket.on("connect", refresh);
    socket.on("bid:updated", onBidUpdated);
    socket.on("load:assigned", onBidUpdated);
    if (role === "carrier") socket.on("carrier:verificationChanged", refresh);
    refresh();
    return () => {
      socket.off("connect", refresh);
      socket.off("bid:updated", onBidUpdated);
      socket.off("load:assigned", onBidUpdated);
      socket.off("carrier:verificationChanged", refresh);
      cancel();
    };
  }, [id, role, refresh, cancel]);

  function update(path: `/${string}`, init: RequestInit) {
    setBusy(true);
    setError("");
    write<Load>(path, {
      init,
      onSuccess: ({ data }) => {
        cancel();
        setLoad(data);
        setError("");
      },
      onError: (error) => setError(error instanceof Error ? error.message : "Could not update the load."),
      onSettled: () => setBusy(false),
    });
  }

  return <section>
    <h1>Load details</h1>
    {role === "shipper" && <nav className="context-nav" aria-label="Load"><Link href="/shipper/loads">Your loads</Link></nav>}
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Updating your load…</p>}
    {!load && !error && <p role="status">Loading load…</p>}
    {load && <>
      <div className="card">
        <h2>{load.description}{" "}<StatusBadge status={load.status} label={`(${load.status})`} /></h2>
        <dl>
          <dt>Pickup</dt><dd>{load.pickupCity}, {load.pickupRegion} ({load.pickupLat}, {load.pickupLng})</dd>
          <dt>Ready at</dt><dd><LocalTime value={load.pickupReadyAt} /></dd>
          <dt>Delivery</dt><dd>{load.deliveryCity}, {load.deliveryRegion} ({load.deliveryLat}, {load.deliveryLng})</dd>
          <dt>Deliver by</dt><dd><LocalTime value={load.deliveryBy} /></dd>
        </dl>
      </div>
      {(load.status === "ASSIGNED" || load.status === "COMPLETED") &&
        <AssignmentSummary key={`assignment-${load.id}`} loadId={load.id} role={role} />}
      {role === "shipper" && <>
        {load.status === "DRAFT" && <LoadForm key={load.updatedAt} load={load} busy={busy} onSave={(input) => update(`/loads/${id}`, { method: "PATCH", body: JSON.stringify(input) })} />}
        <div className="actions">
          {load.status === "DRAFT" && <button type="button" disabled={busy} onClick={() => update(`/loads/${id}/publish`, { method: "POST" })}>Publish load</button>}
          {(load.status === "DRAFT" || load.status === "OPEN") && <button className="secondary" type="button" disabled={busy}
            onClick={() => update(`/loads/${id}/cancel`, { method: "POST" })}>Cancel load</button>}
        </div>
      </>}
      <LoadBids key={load.id} load={load} role={role} onChange={refresh} />
    </>}
  </section>;
}
