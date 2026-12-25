"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Textarea } from "../../components/ui/input";
import { useRequestScope } from "../../lib/use-request-scope";
import type { AdminCarrier, CarrierProfile } from "./types";
import { VerificationBadge } from "./VerificationBadge";
import { ActionButton, useActionPhase } from "../ui/action-button";
import { Field } from "../ui/field";
import { Pager, pageSize } from "../ui/page";
import { Table } from "../ui/presentation";
import { Segmented } from "../ui/segmented";

export function PendingCarriersPage() {
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<AdminCarrier[]>();
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const { json, cancel } = useRequestScope();

  useEffect(() => {
    json<AdminCarrier[]>(`/admin/carriers?status=PENDING&limit=${pageSize}&offset=${offset}`, {
      onSuccess: ({ data, meta }) => {
        setRows(data);
        setHasMore(meta?.hasMore ?? false);
      },
      onError: (error) => setError(error instanceof Error ? error.message : "Could not load pending reviews."),
    });
    return cancel;
  }, [offset, json, cancel]);

  function goToPage(nextOffset: number) {
    setRows(undefined);
    setError("");
    setOffset(nextOffset);
  }

  return <section>
    <h1>Pending carrier reviews</h1>
    {error && <p role="alert">{error}</p>}
    {rows ? (rows.length ? <Table label="Pending carrier reviews" headers={["Carrier", "Motor carrier license", "Status"]}>
      {rows.map(({ carrierProfile, user }) => <tr key={carrierProfile.id}>
        <td><Link href={`/admin/carriers/${carrierProfile.id}`}>{user.displayName}</Link></td>
        <td>{carrierProfile.motorCarrierLicense}</td>
        <td><VerificationBadge status={carrierProfile.verificationStatus} /></td>
      </tr>)}
    </Table> : <p className="empty">No pending reviews.</p>) : !error && <p role="status">Loading reviews…</p>}
    {rows && <Pager unit="reviews" offset={offset} count={rows.length} hasMore={hasMore} onChange={goToPage} />}
  </section>;
}

export function CarrierReviewPage({ id }: { id: string }) {
  const [carrier, setCarrier] = useState<AdminCarrier>();
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [error, setError] = useState("");
  const [phase, setPhase] = useActionPhase();
  const [active, setActive] = useState<"review" | "download">();
  const busy = phase === "busy";
  const { json: read, cancel } = useRequestScope();
  const { json: write, blob } = useRequestScope();

  useEffect(() => {
    read<AdminCarrier>(`/admin/carriers/${id}`, {
      onSuccess: ({ data }) => setCarrier(data),
      onError: (error) => setError(error instanceof Error ? error.message : "Could not load the carrier profile."),
    });
    return cancel;
  }, [id, read, cancel]);

  function start(action: "review" | "download") {
    setActive(action);
    setPhase("busy");
    setError("");
  }
  function onError(failure: unknown) {
    setPhase("idle");
    setError(failure instanceof Error ? failure.message : "The request could not be completed.");
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!carrier) return;
    const note = String(new FormData(event.currentTarget).get("reviewNote")).trim();
    if (decision === "REJECTED" && !note) { setError("Enter a rejection note."); return; }
    start("review");
    write<CarrierProfile>(`/admin/carriers/${id}/review`, {
      init: {
        method: "POST",
        body: JSON.stringify({ decision, expectedRevision: carrier.carrierProfile.verificationRevision, reviewNote: note || undefined }),
      },
      onSuccess: ({ data }) => { setPhase("done"); setCarrier({ ...carrier, carrierProfile: data }); },
      onError,
    });
  }

  function download() {
    start("download");
    blob(`/admin/carriers/${id}/insurance`, {
      onSuccess: (certificate) => {
        const url = URL.createObjectURL(certificate);
        const link = document.createElement("a");
        const extensions: Record<string, string> = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" };
        link.href = url;
        link.download = `insurance${extensions[certificate.type] ?? ""}`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setPhase("done");
      },
      onError,
    });
  }

  const profile = carrier?.carrierProfile;
  return <section>
    <h1>Carrier review</h1>
    <nav className="context-nav" aria-label="Review"><Link href="/admin/carriers">Pending reviews</Link></nav>
    {error && <p role="alert">{error}</p>}
    {!carrier && !error && <p role="status">Loading carrier…</p>}
    {carrier && profile && <div className="card" aria-busy={busy}>
      <h2>{carrier.user.displayName}</h2>
      <p><VerificationBadge status={profile.verificationStatus} /></p>
      <dl>
        <dt>Email</dt><dd>{carrier.user.email}</dd>
        <dt>Motor carrier license</dt><dd>{profile.motorCarrierLicense ?? "—"}</dd>
        <dt>Safety rating</dt><dd>{profile.safetyRating?.replaceAll("_", " ") ?? "—"}</dd>
        {profile.reviewNote && <><dt>Reviewer note</dt><dd>{profile.reviewNote}</dd></>}
      </dl>
      {profile.insurance && <ActionButton variant="outline" phase={active === "download" ? phase : "idle"} disabled={busy} busyLabel="Downloading" doneLabel="Downloaded" onClick={download}>Download certificate</ActionButton>}
      {profile.verificationStatus === "PENDING" && <form onSubmit={review}>
        <fieldset disabled={busy}>
          <legend>Verification decision</legend>
          <Segmented label="Decision" className="mb-4" options={[["APPROVED", "Approve"], ["REJECTED", "Reject"]]} value={decision} onChange={setDecision} disabled={busy} />
          <Field label="Review note" className="mb-4 max-w-124">{(control) => <Textarea {...control} name="reviewNote" maxLength={500} required={decision === "REJECTED"} />}</Field>
          <h3>Review checklist</h3>
          <ul>
            <li>Confirm the insurance certificate is valid, the name matches the carrier, and the certificate has not expired.</li>
            <li>Confirm the MC number format.</li>
            <li>Confirm the safety rating is not UNSATISFACTORY.</li>
          </ul>
          <ActionButton type="submit" variant={decision === "APPROVED" ? "default" : "destructive"} phase={active === "review" ? phase : "idle"} busyLabel="Saving" doneLabel="Saved">{decision === "APPROVED" ? "Approve carrier" : "Reject carrier"}</ActionButton>
        </fieldset>
      </form>}
      {busy && <p role="status">Working on the carrier review…</p>}
    </div>}
  </section>;
}
