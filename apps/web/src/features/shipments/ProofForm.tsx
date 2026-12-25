"use client";

import { Camera } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { ActionButton, type ActionPhase } from "../ui/action-button";

const maxBytes = 5 * 1024 * 1024;

function fileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProofForm({ disabled, phase, onSubmit, samplePhoto }: { disabled: boolean; samplePhoto?: string; phase: ActionPhase; onSubmit: (body: FormData) => void }) {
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
    if (!photo && !samplePhoto) { setProblem("Choose the delivery photo first."); return; }
    onSubmit(new FormData(event.currentTarget));
  }

  return <form onSubmit={submit} noValidate className="grid gap-2.5">
    {/* The native input covers the whole area, so drag and drop, keyboard and camera capture all keep working. */}
    <div className="relative grid justify-items-center rounded-[12px] border-[1.5px] border-dashed border-marker bg-raised p-5 text-center outline-offset-2 outline-ring has-focus-visible:outline-2">
      {photo ? <img src={photo.url} alt="Selected proof of delivery" className="h-24 max-w-full rounded-lg object-cover" />
        : <Camera className="size-7 text-cobalt" strokeWidth={1.8} aria-hidden="true" />}
      <span className="mt-1.5 max-w-full truncate font-medium">{photo?.name ?? (samplePhoto ? `${samplePhoto} is ready` : "Add the delivery photo")}</span>
      <span className="text-xs text-ink-muted">{photo ? `${fileSize(photo.size)}. Click to choose another.` : "JPEG or PNG, up to 5 MB"}</span>
      {!samplePhoto && <input type="file" name="file" accept="image/jpeg,image/png" capture="environment" disabled={disabled} required aria-label="Proof of delivery photo"
        aria-invalid={Boolean(problem)} aria-describedby={problem ? "proof-problem" : undefined}
        className="absolute inset-0 cursor-pointer opacity-0 file:cursor-pointer disabled:cursor-not-allowed" onChange={(event) => choose(event.currentTarget)} />}
    </div>
    {problem && <p id="proof-problem" role="alert" className="text-sm text-bad">{problem}</p>}
    <ActionButton type="submit" phase={phase} disabled={disabled}>Upload proof of delivery</ActionButton>
  </form>;
}
