"use client";

import { Download, FileText } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/input";
import { Skeleton } from "../../components/ui/skeleton";
import { apiFetch, apiFetchBlob } from "../../lib/api";
import { know } from "../../lib/kept";
import { useRequestScope } from "../../lib/use-request-scope";
import { ActionButton, type ActionPhase } from "../ui/action-button";
import { Crossfade, Waiting } from "../ui/crossfade";
import { Field } from "../ui/field";
import { fileSize } from "../ui/file-drop";
import { errorMessage, Loading, RetryPanel } from "../ui/page";
import { LocalTime, Notice } from "../ui/presentation";
import { useKeptQuery, type Source } from "../ui/use-kept-query";
import { certificateKind, certificateName } from "./certificate";
import type { AdminCarrier, Insurance } from "./types";
import { VerificationBadge } from "./VerificationBadge";

type Decision = "APPROVED" | "REJECTED";
const carrierSource: Source<string, AdminCarrier> = { name: "carrier", read: async (id, signal) => (await apiFetch<AdminCarrier>(`/admin/carriers/${id}`, { signal })).data };
/** A replaced certificate gets a new id, so the file behind one id is read once. */
const certificateSource: Source<{ carrierId: string; insuranceId: string }, Blob> = { name: "certificate", read: ({ carrierId, insuranceId }, signal) =>
  know(`file/${insuranceId}`, async () => ({ data: await apiFetchBlob(`/admin/carriers/${carrierId}/insurance`, { signal }) })) };

/** Shows the file itself. Phones have no PDF viewer inside a page, so there it is a download. */
function Certificate({ carrierId, insurance, name }: { carrierId: string; insurance: Insurance; name: string }) {
  const { shown, error, blocked, retry } = useKeptQuery(certificateSource, { carrierId, insuranceId: insurance.id });
  const [file, setFile] = useState<{ url: string; type: string }>();
  const content = shown?.value;
  useEffect(() => {
    if (!content) return;
    const url = URL.createObjectURL(content);
    setFile({ url, type: content.type });
    return () => URL.revokeObjectURL(url);
  }, [content]);

  const pdf = insurance.mimeType === "application/pdf";
  const box = "h-90 w-full rounded-button bg-sunken";
  return <section aria-labelledby="certificate">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 id="certificate" className="font-medium">Insurance certificate</h3>
        <p className="mt-0.5 text-sm text-ink-muted">{certificateKind(insurance.mimeType)}, {fileSize(insurance.sizeBytes)}, uploaded <LocalTime value={insurance.uploadedAt} /></p></div>
      {file ? <Button asChild variant="outline"><a href={file.url} download={certificateName(file.type)}><Download aria-hidden="true" />Download certificate</a></Button>
        : <Button variant="outline" disabled><Download aria-hidden="true" />Download certificate</Button>}
    </div>
    <div className="mt-4">
      {blocked ? <Notice retry={retry}>{errorMessage(error, "Could not load the certificate.")}</Notice> : !file ? <Skeleton className={`${box} late`} />
        : pdf ? <>
          <iframe src={`${file.url}#toolbar=0&navpanes=0`} title={`Insurance certificate of ${name}`} className={`${box} max-lg:hidden`} />
          <div className="grid justify-items-center gap-1.5 rounded-button bg-sunken p-8 text-center text-sm text-ink-muted lg:hidden"><FileText className="size-7 text-cobalt" strokeWidth={1.8} aria-hidden="true" />Download the certificate to read it on this screen.</div>
        </> : <img src={file.url} alt={`Insurance certificate of ${name}`} className={`${box} object-contain`} />}
    </div>
  </section>;
}

function CheckItem({ title, value, children }: { title: string; value: ReactNode; children: ReactNode }) {
  return <li className="border-line-soft not-last:border-b"><label className="flex cursor-pointer items-start gap-3.5 py-4">
    <input type="checkbox" className="mt-0.75 size-4.5 shrink-0 cursor-pointer rounded-[4px] accent-cobalt" />
    <span className="min-w-0 flex-1"><span className="flex flex-wrap justify-between gap-x-4"><span className="font-medium">{title}</span><span className="[overflow-wrap:anywhere]">{value}</span></span>
      <span className="mt-0.5 block text-sm text-ink-muted">{children}</span></span>
  </label></li>;
}

/** Mounted once for each submission of each carrier, so a note or a tick never carries over to details nobody has checked. */
function Review({ carrier: { carrierProfile: profile, user }, stale, next, error, setError, onDecided }: {
  carrier: AdminCarrier; stale: boolean; next?: { id: string; name: string }; onDecided: (done?: () => void) => void;
  /** Held outside, because the reason a decision was refused has to outlive the submission it was about. */
  error: string; setError: (text: string) => void;
}) {
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [active, setActive] = useState<Decision>();
  const [phase, setPhase] = useState<ActionPhase>("idle");
  const { json } = useRequestScope();
  const busy = phase === "busy";
  const { id, insurance, safetyRating, verificationStatus: status } = profile;

  function decide(decision: Decision) {
    const reviewNote = note.trim();
    if (decision === "REJECTED" && !reviewNote) {
      setNoteError("Say what the carrier has to fix.");
      document.getElementById("review")?.querySelector("textarea")?.focus();
      return;
    }
    setActive(decision);
    setPhase("busy");
    setError("");
    json(`/admin/carriers/${id}/review`, {
      init: { method: "POST", body: JSON.stringify({ decision, expectedRevision: profile.verificationRevision, reviewNote: reviewNote || undefined }) },
      onSuccess: () => onDecided(() => setPhase("idle")),
      onError: (failure) => { setPhase("idle"); setError(errorMessage(failure, "The decision was not saved.")); onDecided(); },
    });
  }

  return <article className="panel p-[clamp(1.5rem,3vw,2rem)]" aria-label={`Review of ${user.displayName}`}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><h2 className="text-lg font-medium [overflow-wrap:anywhere]">{user.displayName}</h2><p className="mt-0.5 text-sm text-ink-muted [overflow-wrap:anywhere]">{user.email}</p></div>
      <VerificationBadge status={status} large />
    </header>
    <div className="mt-7">{insurance ? <Certificate key={insurance.id} carrierId={id} insurance={insurance} name={user.displayName} /> : <p className="text-ink-muted">No insurance certificate is uploaded.</p>}</div>
    <h3 className="mt-8 font-medium">Before you decide</h3>
    <ul className="mt-1.5">
      <CheckItem title="Certificate" value={user.displayName}>It is valid, it has not expired, and it names this carrier.</CheckItem>
      <CheckItem title="Motor carrier license" value={profile.motorCarrierLicense ?? "Missing"}>The MC number has the right format.</CheckItem>
      <CheckItem title="Safety rating" value={<span className={safetyRating === "UNSATISFACTORY" ? "font-medium text-bad" : undefined}>{safetyRating?.replaceAll("_", " ") ?? "Missing"}</span>}>The rating is not UNSATISFACTORY.</CheckItem>
    </ul>
    <Crossfade id={status} className="mt-5">
      {status === "PENDING" ? <div id="review" aria-busy={busy}>
        <Field label="Note to the carrier" aside="Needed to reject" error={noteError || undefined}>{(control) =>
          <Textarea {...control} rows={3} maxLength={500} disabled={busy} value={note} onChange={(event) => { setNote(event.target.value); setNoteError(""); }} />}</Field>
        {error && <Notice className="mt-4">{error}</Notice>}
        <div className="mt-5 flex flex-wrap gap-2.5">
          <ActionButton phase={active === "APPROVED" ? phase : "idle"} disabled={busy || stale} busyLabel="Approving" onClick={() => decide("APPROVED")}>Approve carrier</ActionButton>
          <ActionButton variant="destructive" phase={active === "REJECTED" ? phase : "idle"} disabled={busy || stale} busyLabel="Rejecting" onClick={() => decide("REJECTED")}>Reject carrier</ActionButton>
        </div>
      </div> : <div className="flex flex-wrap items-center justify-between gap-4 rounded-button bg-quiet p-5">
        <div className="min-w-0"><p className="font-medium">{status === "APPROVED" ? `${user.displayName} can bid on loads now` : status === "REJECTED" ? "Sent back to the carrier" : "Not submitted yet"}</p>
          <p className="mt-0.5 text-sm text-ink-muted [overflow-wrap:anywhere]">{profile.reviewNote ?? (profile.reviewedAt ? <>Decided <LocalTime value={profile.reviewedAt} /></> : "The carrier is still working on this profile.")}</p></div>
        {next ? <Button asChild><Link href={`/admin/carriers/${next.id}`} scroll={false}>Review {next.name}</Link></Button> : <Button asChild variant="outline"><Link href="/admin/carriers">Back to the queue</Link></Button>}
      </div>}
    </Crossfade>
  </article>;
}

export function ReviewPanel({ id, next, onDecided }: { id: string; next?: { id: string; name: string }; onDecided: () => void }) {
  const { shown, error, blocked, pending, ask, update, retry, retrying } = useKeptQuery(carrierSource, id);
  const [refusal, setRefusal] = useState({ id, text: "" });
  useEffect(() => ask(id));

  if (blocked) return <RetryPanel title="This carrier did not open" message={errorMessage(error, "Could not load the carrier profile.")} retry={retry} retrying={retrying} />;
  if (!shown) return <Loading label="Loading carrier…" className="panel p-8"><Skeleton className="h-7 w-52" /><Skeleton className="mt-2 h-5 w-40" /><Skeleton className="mt-7 h-90" /><Skeleton className="mt-8 h-44" /></Loading>;
  return <>
    {error !== undefined && <Notice className="mb-4" retry={retry}>{errorMessage(error, "Could not update this carrier.")}</Notice>}
    <Waiting on={pending}><Crossfade id={shown.key}>
      <Review key={shown.value.carrierProfile.verificationRevision} carrier={shown.value} stale={pending} next={next}
        error={refusal.id === shown.query ? refusal.text : ""} setError={(text) => setRefusal({ id: shown.query, text })} onDecided={(done = () => {}) => { update(done); onDecided(); }} />
    </Crossfade></Waiting>
  </>;
}
