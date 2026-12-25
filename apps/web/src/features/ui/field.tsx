import { useId, type ReactNode } from "react";
import { Label } from "../../components/ui/label";
import { cn } from "../../lib/utils";

export type FieldControl = { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined };

/** A label, one control and the line below it. `group` is for a control made of several buttons. */
export function Field({ label, aside, hint, error, group, className, children }: {
  label: string; aside?: ReactNode; hint?: ReactNode; error?: string; group?: boolean; className?: string; children: (control: FieldControl) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  const noteId = `${id}-note`;
  const labelId = `${id}-label`;
  return <div role={group ? "group" : undefined} aria-labelledby={group ? labelId : undefined} className={cn("min-w-0", className)}>
    <div className="mb-1.75 flex justify-between gap-3">
      {group ? <span id={labelId} className="text-sm font-medium">{label}</span> : <Label htmlFor={id}>{label}</Label>}
      {aside && <span className="text-xs text-ink-muted">{aside}</span>}
    </div>
    {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? noteId : undefined })}
    {note && <p id={noteId} className={cn("m-0 mt-1.5 text-sm", error ? "text-bad" : "text-ink-muted")}>{note}</p>}
  </div>;
}
