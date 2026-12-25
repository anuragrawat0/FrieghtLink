"use client";

import { ImageUp } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { ActionButton, type ActionPhase } from "../ui/action-button";

const maxBytes = 5 * 1024 * 1024;

function fileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProofForm({ disabled, phase, onSubmit }: { disabled: boolean; phase: ActionPhase; onSubmit: (body: FormData) => void }) {
  const [photo, setPhoto] = useState<{ url: string; name: string; size: number }>();
  const [problem, setProblem] = useState("");
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    const issue = !file ? "" : !["image/jpeg", "image/png"].includes(file.type) ? "Choose a JPEG or PNG photo."
      : file.size > maxBytes ? `This photo is ${fileSize(file.size)}. The limit is 5 MB.` : "";
    if (issue) input.value = "";
    setProblem(issue);
    setPhoto(file && !issue ? { url: URL.createObjectURL(file), name: file.name, size: file.size } : undefined);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo) { setProblem("Choose the delivery photo first."); return; }
    onSubmit(new FormData(event.currentTarget));
  }

  return <form onSubmit={submit} noValidate className="grid gap-3">
    {/* The native input covers the whole area, so drag and drop, keyboard and camera capture all keep working. */}
    <div className="relative overflow-hidden rounded-lg border border-dashed border-line-control outline-offset-2 outline-ring hover:bg-canvas has-focus-visible:outline-2">
      {photo ? <div className="flex items-center gap-3 p-2">
        <img src={photo.url} alt="Selected proof of delivery" className="size-20 rounded-md object-cover" />
        <span className="min-w-0"><span className="block truncate font-medium">{photo.name}</span>
          <span className="block text-sm text-ink-muted tabular-nums">{fileSize(photo.size)}. Click to choose another.</span></span>
      </div> : <div className="grid justify-items-center gap-1 px-4 py-6 text-center">
        <ImageUp className="mb-1 size-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
        <span className="font-medium">Add the delivery photo</span>
        <span className="text-sm text-ink-muted">JPEG or PNG, up to 5 MB</span>
      </div>}
      <input type="file" name="file" accept="image/jpeg,image/png" capture="environment" disabled={disabled} required aria-label="Proof of delivery photo"
        aria-invalid={Boolean(problem)} aria-describedby={problem ? "proof-problem" : undefined}
        className="absolute inset-0 cursor-pointer opacity-0 file:cursor-pointer disabled:cursor-not-allowed" onChange={(event) => choose(event.currentTarget)} />
    </div>
    {problem && <p id="proof-problem" role="alert" className="text-sm text-bad">{problem}</p>}
    <ActionButton type="submit" size="lg" phase={phase} disabled={disabled}>Upload proof of delivery</ActionButton>
  </form>;
}
