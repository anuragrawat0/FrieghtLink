"use client";

import { Camera } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { ActionButton, type ActionPhase } from "../ui/action-button";
import { FileDrop, fileSize } from "../ui/file-drop";

const maxBytes = 5 * 1024 * 1024;

export function ProofForm({ disabled, phase, onSubmit, samplePhoto }: { disabled: boolean; samplePhoto?: string; phase: ActionPhase; onSubmit: (body: FormData) => void }) {
  // The API may have saved an upload whose answer never arrived. The same photo stays the same event, so a retry finds it.
  const [photo, setPhoto] = useState<{ url: string; name: string; size: number; eventId: string }>();
  const [problem, setProblem] = useState("");
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    const issue = !file ? "" : !["image/jpeg", "image/png"].includes(file.type) ? "Choose a JPEG or PNG photo."
      : file.size > maxBytes ? `This photo is ${fileSize(file.size)}. The limit is 5 MB.` : "";
    if (issue) input.value = "";
    setProblem(issue);
    setPhoto(file && !issue ? { url: URL.createObjectURL(file), name: file.name, size: file.size, eventId: crypto.randomUUID() } : undefined);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo && !samplePhoto) { setProblem("Choose the delivery photo first."); return; }
    const body = new FormData(event.currentTarget);
    if (photo) body.set("clientEventId", photo.eventId);
    onSubmit(body);
  }

  return <form onSubmit={submit} noValidate className="grid gap-2.5">
    <FileDrop icon={Camera} preview={photo && <img src={photo.url} alt="Selected proof of delivery" className="h-24 max-w-full rounded-lg object-cover" />}
      title={photo?.name ?? (samplePhoto ? `${samplePhoto} is ready` : "Add the delivery photo")} detail={photo ? `${fileSize(photo.size)}. Click to choose another.` : "JPEG or PNG, up to 5 MB"}
      input={samplePhoto ? undefined : {
        name: "file", accept: "image/jpeg,image/png", capture: "environment", disabled, required: true, "aria-label": "Proof of delivery photo",
        "aria-invalid": Boolean(problem), "aria-describedby": problem ? "proof-problem" : undefined, onChange: (event) => choose(event.currentTarget),
      }} />
    {problem && <p id="proof-problem" role="alert" className="text-sm text-bad">{problem}</p>}
    <ActionButton type="submit" data-action="PROOF" phase={phase} disabled={disabled}>Upload proof of delivery</ActionButton>
  </form>;
}
