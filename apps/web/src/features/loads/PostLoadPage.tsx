"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useRequestScope } from "../../lib/use-request-scope";
import type { ActionPhase } from "../ui/action-button";
import { errorMessage, PageHeader } from "../ui/page";
import { Notice } from "../ui/presentation";
import { LoadEditor, type LoadAction } from "./LoadEditor";
import type { Load, LoadInput } from "./types";

export function PostLoadPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<ActionPhase>("idle");
  const [active, setActive] = useState<LoadAction>();
  const [error, setError] = useState("");
  // The load exists but did not go live. Submitting again must not create a second one.
  const [savedDraft, setSavedDraft] = useState<string>();
  const { json: write } = useRequestScope();

  // The button keeps working until the load itself opens.
  const finish = (id: string) => router.push(`/shipper/loads/${id}`);

  function publish(id: string) {
    write<Load>(`/loads/${id}/publish`, {
      init: { method: "POST" },
      onSuccess: () => finish(id),
      onError: (failure) => { setPhase("idle"); setError(errorMessage(failure, "Could not publish the saved draft.")); },
    });
  }

  function submit(action: LoadAction, input: LoadInput) {
    setActive(action);
    setPhase("busy");
    setError("");
    write<Load>(savedDraft ? `/loads/${savedDraft}` : "/loads", {
      init: { method: savedDraft ? "PATCH" : "POST", body: JSON.stringify(input) },
      onSuccess: ({ data }) => {
        if (action === "save") { finish(data.id); return; }
        setSavedDraft(data.id);
        publish(data.id);
      },
      onError: (failure) => { setPhase("idle"); setError(errorMessage(failure, "Could not create the load.")); },
    });
  }

  return <>
    <PageHeader back={{ href: "/shipper/loads", label: "All loads" }} title="Post a load" />
    <LoadEditor phase={phase} active={active} onSubmit={submit} notice={error && <Notice>
      {error}{savedDraft && <> Your load is saved as a draft. <Link href={`/shipper/loads/${savedDraft}`} className="font-medium underline underline-offset-4">Open the saved draft</Link></>}
    </Notice>} />
  </>;
}
