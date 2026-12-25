"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { safetyRatings, type CarrierProfile } from "./types";
import { VerificationBadge } from "./VerificationBadge";
import { ActionButton, useActionPhase } from "../ui/action-button";
import { Field } from "../ui/field";
import { LocalTime } from "../ui/presentation";

type SafetyRating = (typeof safetyRatings)[number];
type Action = "save" | "upload" | "submit";

export function CarrierProfilePage() {
  const [profile, setProfile] = useState<CarrierProfile>();
  const [picked, setRating] = useState<SafetyRating>();
  const rating = picked ?? profile?.safetyRating ?? "";
  const [error, setError] = useState("");
  const [phase, setPhase] = useActionPhase();
  const [active, setActive] = useState<Action>();
  const busy = phase === "busy";
  const phaseOf = (action: Action) => action === active ? phase : "idle";
  const { json: read, cancel } = useRequestScope();
  const { json: write } = useRequestScope();

  const refresh = useCallback(() => {
    read<CarrierProfile>("/carriers/me", {
      onSuccess: ({ data }) => setProfile(data),
      onError: (error) => setError(error instanceof Error ? error.message : "Could not load your profile."),
    });
  }, [read]);

  useEffect(() => {
    const socket = connectSocket();
    socket.on("connect", refresh);
    socket.on("carrier:verificationChanged", refresh);
    refresh();
    return () => {
      socket.off("connect", refresh);
      socket.off("carrier:verificationChanged", refresh);
      cancel();
    };
  }, [refresh, cancel]);

  function changeProfile(action: Action, path: `/${string}`, init: RequestInit) {
    setActive(action);
    setPhase("busy");
    setError("");
    write(path, {
      init,
      onSuccess: () => { setPhase("done"); refresh(); },
      onError: (error) => { setPhase("idle"); setError(error instanceof Error ? error.message : "Could not update your profile."); },
    });
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating) { setError("Select a safety rating."); return; }
    const form = new FormData(event.currentTarget);
    changeProfile("save", "/carriers/me", {
      method: "PATCH",
      body: JSON.stringify({ motorCarrierLicense: form.get("motorCarrierLicense"), safetyRating: rating }),
    });
  }

  function uploadInsurance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    changeProfile("upload", "/carriers/me/insurance", { method: "PUT", body: form });
  }

  const editable = profile?.verificationStatus === "DRAFT" || profile?.verificationStatus === "REJECTED";
  return <section>
    <h1>Carrier verification</h1>
    <div className="actions">
      <Button asChild variant="outline"><Link href="/carrier/loads">Browse loads</Link></Button>
      <Button asChild variant="outline"><Link href="/carrier/shipments">My shipments</Link></Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!profile && !error && <p role="status">Loading profile…</p>}
    {profile && <div className="card" aria-busy={busy}>
      <p><VerificationBadge status={profile.verificationStatus} /></p>
      {profile.reviewNote && <p>Reviewer note — {profile.reviewNote}</p>}
      <form onSubmit={saveProfile} key={`${profile.motorCarrierLicense}:${profile.safetyRating}`}>
        <fieldset disabled={busy || !editable}>
          <legend>Carrier profile</legend>
          <Field label="Motor carrier license" className="mb-4 max-w-124">{(control) => <Input {...control} name="motorCarrierLicense" maxLength={40} defaultValue={profile.motorCarrierLicense ?? ""} required />}</Field>
          <Field label="Safety rating" className="mb-4 max-w-124">{(control) => <Select value={rating} onValueChange={(next) => setRating(next as SafetyRating)}>
            <SelectTrigger {...control}><SelectValue placeholder="Select a rating" /></SelectTrigger>
            <SelectContent>{safetyRatings.map((option) => <SelectItem key={option} value={option}>{option.replaceAll("_", " ")}</SelectItem>)}</SelectContent>
          </Select>}</Field>
          {editable && <ActionButton type="submit" phase={phaseOf("save")} busyLabel="Saving" doneLabel="Saved">Save profile</ActionButton>}
        </fieldset>
      </form>
      <p className="muted">{profile.insurance ? <>Insurance uploaded <LocalTime value={profile.insurance.uploadedAt} />.</> : "No insurance certificate uploaded."}</p>
      {editable && <>
        <form className="actions" onSubmit={uploadInsurance}>
          <Field label="Insurance certificate" className="w-full max-w-124" hint="PDF, JPEG or PNG, up to 10 MB.">{(control) => <Input {...control} type="file" name="file" accept="application/pdf,image/jpeg,image/png" required disabled={busy}
            className="py-1.75 pl-1.75 file:mr-3 file:h-8 file:rounded-lg file:bg-sunken file:px-3 file:text-sm file:font-medium" />}</Field>
          <ActionButton type="submit" variant="outline" phase={phaseOf("upload")} disabled={busy} busyLabel="Uploading" doneLabel="Uploaded">Upload certificate</ActionButton>
        </form>
        <p><ActionButton phase={phaseOf("submit")} busyLabel="Submitting" doneLabel="Submitted" disabled={busy || !profile.motorCarrierLicense || !profile.safetyRating || !profile.insurance}
          onClick={() => changeProfile("submit", "/carriers/me/verification", { method: "POST" })}>Submit for review</ActionButton></p>
      </>}
      {busy && <p role="status">Updating carrier profile…</p>}
    </div>}
  </section>;
}
