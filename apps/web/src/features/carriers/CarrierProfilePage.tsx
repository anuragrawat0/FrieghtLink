"use client";

import { Check, FileText } from "lucide-react";
import Link from "next/link";
import { useCallback, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Skeleton } from "../../components/ui/skeleton";
import { apiFetch, ApiError } from "../../lib/api";
import { useRequestScope } from "../../lib/use-request-scope";
import { cn } from "../../lib/utils";
import { ActionButton, type ActionPhase } from "../ui/action-button";
import { Crossfade } from "../ui/crossfade";
import { Field } from "../ui/field";
import { FileDrop, fileSize } from "../ui/file-drop";
import { errorMessage, Loading, PageHeader, RetryPanel } from "../ui/page";
import { LocalTime, Notice } from "../ui/presentation";
import { useKeptQuery, type Screen } from "../ui/use-kept-query";
import { useLiveEvents } from "../ui/use-live-refresh";
import { certificateKind, certificateTypes, maxCertificateBytes } from "./certificate";
import { safetyRatings, type CarrierProfile, type VerificationStatus } from "./types";
import { VerificationBadge } from "./VerificationBadge";

type SafetyRating = (typeof safetyRatings)[number];
type Action = "save" | "upload" | "submit";
type Failure = { action: Action; field?: "license" | "rating" | "file"; text: string };

const events = ["carrier:verificationChanged"];
export const ownProfile: Screen<"", CarrierProfile> = { name: "profile", first: () => "", read: async (_, signal) => (await apiFetch<CarrierProfile>("/carriers/me", { signal })).data };
const ratingName = (rating: SafetyRating) => rating.replaceAll("_", " ");

function Step({ number, title, done, note = done ? "Done" : "To do", current, children }: { number: number; title: string; done: boolean; note?: string; current: boolean; children: ReactNode }) {
  return <li aria-current={current ? "step" : undefined} className="panel p-6">
    <div className="flex items-center gap-4">
      <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-medium transition-colors duration-200",
        done ? "bg-good-soft text-good" : current ? "bg-cobalt text-surface" : "bg-sunken text-ink-muted")}>{done ? <Check className="size-4" strokeWidth={2.6} /> : number}</span>
      <h2 className="flex-1 text-md font-medium">{title}</h2>
      <Crossfade id={note} className="text-sm text-ink-muted">{note}</Crossfade>
    </div>
    <div className="mt-4 sm:pl-12">{children}</div>
  </li>;
}

function SavedValue({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-0.5 font-medium [overflow-wrap:anywhere]">{children}</dd></div>;
}

/** Says where the profile stands and the one thing that moves it forward. */
function NextStep({ profile, missing }: { profile: CarrierProfile; missing?: string }) {
  const messages: Record<VerificationStatus, readonly [title: string, text: string]> = {
    DRAFT: missing ? [`Next: ${missing}`, "An admin needs your details and your insurance certificate before you can see loads and bid on them."]
      : ["Next: submit for review", "Everything an admin needs is here. Check it once more, then submit."],
    PENDING: ["Next: wait for the decision", "An admin is reading your profile. This page updates by itself, and nothing is needed from you."],
    APPROVED: ["Next: find a load", "You can see every open load and place bids."],
    REJECTED: [`Next: ${missing ?? "fix it and submit again"}`, "The reviewer could not approve this profile yet."],
  };
  const { verificationStatus: status, reviewNote, verificationSubmittedAt, reviewedAt } = profile;
  const [title, text] = messages[status];
  return <section aria-label="Verification status" className="panel p-6 lg:sticky lg:top-12">
    <VerificationBadge status={status} large />
    <Crossfade id={title} className="mt-4">
      <h2 className="text-lg font-medium">{title}</h2>
      <p className="mt-1.5 text-ink-muted">{text}</p>
      {status === "REJECTED" && reviewNote && <Notice className="mt-4"><span className="block text-sm">From the reviewer</span>{reviewNote}</Notice>}
      {status === "PENDING" && verificationSubmittedAt && <p className="mt-4 text-sm text-ink-muted">Submitted <LocalTime value={verificationSubmittedAt} /></p>}
      {status === "APPROVED" && <>
        {reviewedAt && <p className="mt-4 text-sm text-ink-muted">Approved <LocalTime value={reviewedAt} /></p>}
        <Button asChild className="mt-5"><Link href="/carrier/loads">Find a load</Link></Button>
      </>}
    </Crossfade>
  </section>;
}

function ProfileSkeleton() {
  return <Loading label="Loading profile…">
    <Skeleton className="h-8 w-28" />
    <div className="mt-6 flex flex-wrap items-start gap-5"><Skeleton className="h-52 flex-[1_1_18rem] rounded-xl lg:order-last" />
      <div className="grid flex-[2_1_30rem] gap-4"><Skeleton className="h-64 rounded-xl" /><Skeleton className="h-60 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div></div>
  </Loading>;
}

export function CarrierProfilePage() {
  const { shown, error, blocked, refresh, update, retry, retrying } = useKeptQuery(ownProfile, ownProfile.first);
  useLiveEvents(refresh, events);
  const [license, setLicense] = useState<string>();
  const [rating, setRating] = useState<SafetyRating>();
  const [file, setFile] = useState<File>();
  const [failure, setFailure] = useState<Failure>();
  const [active, setActive] = useState<Action>();
  const [phase, setPhase] = useState<ActionPhase>("idle");
  const upload = useRef<HTMLFormElement>(null);
  const { json: write } = useRequestScope();
  const send = useCallback((action: Action, path: `/${string}`, init: RequestInit, onDone?: (saved: CarrierProfile, read: boolean) => void) => {
    setActive(action);
    setPhase("busy");
    setFailure(undefined);
    write<CarrierProfile>(path, {
      init,
      onSuccess: ({ data }) => update((read) => { setPhase("idle"); onDone?.(data, read); }),
      onError: (problem) => {
        setPhase("idle");
        setFailure({ action, field: problem instanceof ApiError && problem.code === "LICENSE_IN_USE" ? "license" : undefined, text: errorMessage(problem, "Could not update your profile.") });
        refresh();
      },
    });
  }, [refresh, update, write]);

  if (blocked) return <RetryPanel page title="Your profile did not load" message={errorMessage(error, "Could not load your profile.")} retry={retry} retrying={retrying} />;
  if (!shown) return <ProfileSkeleton />;

  const profile = shown.value;
  const { verificationStatus: status, insurance } = profile;
  const editable = status === "DRAFT" || status === "REJECTED";
  const typed = license ?? profile.motorCarrierLicense ?? "";
  const picked = rating ?? profile.safetyRating ?? "";
  const unsaved = typed.trim() !== (profile.motorCarrierLicense ?? "") || picked !== (profile.safetyRating ?? "");
  const detailed = Boolean(profile.motorCarrierLicense && profile.safetyRating);
  const missing = !detailed ? "add your details" : !insurance ? "upload your certificate" : undefined;
  const current = status === "APPROVED" ? 0 : !detailed ? 1 : !insurance ? 2 : 3;
  const busy = phase === "busy";
  const phaseOf = (action: Action) => action === active ? phase : "idle";
  const problem = (action: Action, field?: Failure["field"]) => failure?.action === action && failure.field === field ? failure.text : undefined;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!typed.trim()) { setFailure({ action: "save", field: "license", text: "Enter your motor carrier license." }); event.currentTarget.querySelector("input")?.focus(); return; }
    if (!picked) { setFailure({ action: "save", field: "rating", text: "Select a safety rating." }); return; }
    send("save", "/carriers/me", { method: "PATCH", body: JSON.stringify({ motorCarrierLicense: typed.trim(), safetyRating: picked }) }, (saved, read) => {
      // The API may write the license differently. The form follows the profile again, or this answer if the profile could not be read.
      setLicense(read ? undefined : saved.motorCarrierLicense ?? undefined);
      setRating(read ? undefined : saved.safetyRating ?? undefined);
      toast.success("Profile saved");
    });
  }

  function choose(input: HTMLInputElement) {
    const next = input.files?.[0];
    const text = !next ? "" : !certificateTypes.includes(next.type) ? "Choose a PDF, JPEG or PNG file." : next.size > maxCertificateBytes ? `This file is ${fileSize(next.size)}. The limit is 10 MB.` : "";
    if (text) input.value = "";
    setFile(text ? undefined : next);
    setFailure(text ? { action: "upload", field: "file", text } : undefined);
  }

  function uploadCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) { setFailure({ action: "upload", field: "file", text: "Choose the certificate first." }); return; }
    send("upload", "/carriers/me/insurance", { method: "PUT", body: new FormData(event.currentTarget) }, () => { upload.current?.reset(); setFile(undefined); });
  }

  const onFile = insurance && <>{certificateKind(insurance.mimeType)}, {fileSize(insurance.sizeBytes)}, uploaded <LocalTime value={insurance.uploadedAt} /></>;
  const fileProblem = problem("upload", "file");
  return <>
    <PageHeader title="Profile" />
    {error !== undefined && <Notice className="mt-5" retry={retry}>{errorMessage(error, "Could not update your profile.")}</Notice>}
    <div className="mt-6 flex flex-wrap items-start gap-5">
      <div className="min-w-0 flex-[1_1_18rem] self-stretch lg:order-last"><NextStep profile={profile} missing={missing} /></div>
      <ol aria-label="Verification steps" aria-busy={busy} className="grid min-w-0 flex-[2_1_30rem] gap-4">
        <Step number={1} title="Details" done={detailed} current={current === 1}>
          {editable ? <form noValidate onSubmit={save} className="grid gap-5">
            <div className="grid gap-x-4 gap-y-5 md:grid-cols-2">
              <Field label="Motor carrier license" hint="Your MC number, such as MC-123456." error={problem("save", "license")}>{(control) =>
                <Input {...control} maxLength={40} autoComplete="off" disabled={busy} value={typed} onChange={(event) => { setLicense(event.target.value); if (failure?.field === "license") setFailure(undefined); }} />}</Field>
              <Field label="Safety rating" hint="As it stands with the FMCSA." error={problem("save", "rating")}>{(control) =>
                <Select value={picked} disabled={busy} onValueChange={(next) => { setRating(next as SafetyRating); if (failure?.field === "rating") setFailure(undefined); }}>
                  <SelectTrigger {...control}><SelectValue placeholder="Select a rating" /></SelectTrigger>
                  <SelectContent>{safetyRatings.map((option) => <SelectItem key={option} value={option}>{ratingName(option)}</SelectItem>)}</SelectContent>
                </Select>}</Field>
            </div>
            {problem("save") && <Notice>{problem("save")}</Notice>}
            <ActionButton type="submit" variant={current === 1 || unsaved ? "default" : "outline"} className="justify-self-start" phase={phaseOf("save")} disabled={busy} busyLabel="Saving">Save profile</ActionButton>
          </form> : <dl className="flex flex-wrap gap-x-12 gap-y-4">
            <SavedValue label="Motor carrier license">{profile.motorCarrierLicense}</SavedValue>
            <SavedValue label="Safety rating">{profile.safetyRating && ratingName(profile.safetyRating)}</SavedValue>
          </dl>}
        </Step>
        <Step number={2} title="Insurance" done={insurance !== null} current={current === 2}>
          {editable ? <form ref={upload} noValidate onSubmit={uploadCertificate} className="grid gap-3">
            <FileDrop icon={FileText} title={file?.name ?? (insurance ? "Your certificate is uploaded" : "Add your insurance certificate")}
              detail={file ? `${fileSize(file.size)}. Click to choose another.` : insurance ? <>{onFile}. Click to replace it.</> : "PDF, JPEG or PNG, up to 10 MB"}
              input={{ name: "file", accept: certificateTypes.join(","), disabled: busy, "aria-label": "Insurance certificate", "aria-invalid": Boolean(fileProblem), "aria-describedby": fileProblem ? "file-problem" : undefined,
                onChange: (event) => choose(event.currentTarget) }} />
            {fileProblem && <p id="file-problem" role="alert" className="text-sm text-bad">{fileProblem}</p>}
            {problem("upload") && <Notice>{problem("upload")}</Notice>}
            <ActionButton type="submit" variant={current === 2 || file ? "default" : "outline"} className="justify-self-start" phase={phaseOf("upload")} disabled={busy} busyLabel="Uploading">Upload certificate</ActionButton>
          </form> : <dl><SavedValue label="Insurance certificate">{onFile}</SavedValue></dl>}
        </Step>
        <Step number={3} title="Review" done={status === "APPROVED"} note={status === "PENDING" ? "In review" : undefined} current={current === 3}>
          <p className="max-w-130 text-ink-muted">{status === "PENDING" ? "An admin is checking your certificate, MC number and safety rating. Your details are locked until they decide." : !editable ? "Your details were checked and are locked." : "An admin checks that the certificate is valid and in your name, that your MC number is well formed, and your safety rating."}</p>
          {editable && <div className="mt-5 grid justify-items-start gap-3">
            {problem("submit") && <Notice>{problem("submit")}</Notice>}
            <ActionButton phase={phaseOf("submit")} disabled={busy || missing !== undefined || unsaved} aria-describedby="submit-note" busyLabel="Submitting"
              onClick={() => send("submit", "/carriers/me/verification", { method: "POST" })}>Submit for review</ActionButton>
            <p id="submit-note" className="text-sm text-ink-muted">{missing ? `First ${missing}.` : unsaved ? "Save your details first." : "You can't change your profile while it is under review."}</p>
          </div>}
        </Step>
      </ol>
    </div>
  </>;
}
