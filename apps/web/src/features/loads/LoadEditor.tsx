"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Textarea } from "../../components/ui/input";
import { ActionButton, type ActionPhase } from "../ui/action-button";
import { DateTimeField } from "../ui/date-time-field";
import { Field } from "../ui/field";
import { dayFromKey, toIso, toLocal, type LocalDateTime } from "../ui/local-time";
import { CityField } from "./CityField";
import { RoutePreview } from "./RoutePreview";
import type { City, Load, LoadInput } from "./types";

type Draft = { description: string; pickup?: City; delivery?: City; ready: LocalDateTime; deadline: LocalDateTime };
type Errors = Partial<Record<keyof Draft, string>>;
export type LoadAction = "save" | "publish";

const maxDescription = 1_000;

function startFrom(load?: Load): Draft {
  return {
    description: load?.description ?? "",
    pickup: load && [load.pickupCity, load.pickupRegion, load.pickupLat, load.pickupLng],
    delivery: load && [load.deliveryCity, load.deliveryRegion, load.deliveryLat, load.deliveryLng],
    ready: toLocal(load?.pickupReadyAt), deadline: toLocal(load?.deliveryBy),
  };
}

function missingTime({ date, time }: LocalDateTime) {
  return !date ? "Pick a day and a time." : !time ? "Pick a time." : undefined;
}

function check({ description, pickup, delivery, ready, deadline }: Draft): Errors {
  const errors: Errors = {
    description: description.trim() ? undefined : "Say what is in the load.",
    pickup: pickup ? undefined : "Choose a city from the list.",
    delivery: delivery ? undefined : "Choose a city from the list.",
    ready: missingTime(ready), deadline: missingTime(deadline),
  };
  if (!errors.ready && !errors.deadline && toIso(deadline) <= toIso(ready)) errors.deadline = "The deadline has to be after the pickup is ready.";
  return errors;
}

/** The form beside its live route. New loads and saved drafts share it. */
export function LoadEditor({ load, active, phase, onSubmit, notice, actions }: {
  load?: Load; active?: LoadAction; phase: ActionPhase; notice?: ReactNode; actions?: ReactNode;
  /** `input` is left out when a saved draft was not changed. */
  onSubmit: (action: LoadAction, input: LoadInput, changed: boolean) => void;
}) {
  const [draft, setDraft] = useState(() => startFrom(load));
  const [shown, setShown] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const errors: Errors = shown ? check(draft) : {};
  const set = <K extends keyof Draft>(key: K) => (value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === "busy") return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action: LoadAction = submitter instanceof HTMLButtonElement && submitter.value === "publish" ? "publish" : "save";
    if (Object.values(check(draft)).some(Boolean)) {
      setShown(true);
      // The fields only know they are invalid after the next render.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const { description, pickup, delivery, ready, deadline } = draft;
    onSubmit(action, {
      description: description.trim(),
      pickupCity: pickup![0], pickupRegion: pickup![1], pickupLat: pickup![2], pickupLng: pickup![3],
      deliveryCity: delivery![0], deliveryRegion: delivery![1], deliveryLat: delivery![2], deliveryLng: delivery![3],
      pickupReadyAt: toIso(ready), deliveryBy: toIso(deadline),
    }, JSON.stringify(draft) !== JSON.stringify(startFrom(load)));
  }

  const phaseOf = (action: LoadAction) => action === active ? phase : "idle";
  const busy = phase === "busy";
  const pair = "grid grid-cols-[repeat(auto-fit,minmax(min(15rem,100%),1fr))] gap-5";
  return <div className="mt-6 flex flex-wrap items-stretch gap-5">
    <form ref={form} noValidate onSubmit={submit} aria-busy={busy} className="panel flex min-w-0 flex-[1.35_1_28.75rem] flex-col gap-7 p-[clamp(1.25rem,2.4vw,2rem)]">
      {notice}
      <Field label="What are you shipping?" aside={`${draft.description.length.toLocaleString("en-US")} of ${maxDescription.toLocaleString("en-US")}`} error={errors.description}>
        {(control) => <Textarea {...control} rows={2} maxLength={maxDescription} value={draft.description} onChange={(event) => set("description")(event.target.value)} />}
      </Field>
      <div className={pair}>
        <CityField label="Pickup city" value={draft.pickup} onChange={set("pickup")} error={errors.pickup} />
        <DateTimeField label="Ready from" value={draft.ready} onChange={set("ready")} error={errors.ready} />
      </div>
      <div className={pair}>
        <CityField label="Delivery city" value={draft.delivery} onChange={set("delivery")} error={errors.delivery} />
        <DateTimeField label="Deliver by" value={draft.deadline} onChange={set("deadline")} error={errors.deadline} from={draft.ready.date ? dayFromKey(draft.ready.date) : undefined} />
      </div>
      <p className="text-sm text-ink-muted">Times are in your local time zone. Publishing locks the route and schedule.</p>
      <div className="mt-auto flex flex-wrap justify-end gap-2.5 border-t border-line-soft pt-6">
        {actions}
        <ActionButton type="submit" value="save" variant="outline" phase={phaseOf("save")} disabled={busy} busyLabel="Saving" doneLabel="Saved">{load ? "Save changes" : "Create draft"}</ActionButton>
        <ActionButton type="submit" value="publish" phase={phaseOf("publish")} disabled={busy} busyLabel="Publishing" doneLabel="Published">{load ? "Publish load" : "Create and publish"}</ActionButton>
      </div>
    </form>
    <RoutePreview pickup={draft.pickup} delivery={draft.delivery} className="flex-[1_1_23.75rem] lg:min-h-140" />
  </div>;
}
