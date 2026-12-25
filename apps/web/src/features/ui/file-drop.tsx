import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export function fileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The native input covers the whole area, so drag and drop, keyboard and camera capture all keep working. */
export function FileDrop({ icon: Icon, preview, title, detail, input }: { icon: LucideIcon; preview?: ReactNode; title: ReactNode; detail: ReactNode; input?: Omit<ComponentProps<"input">, "type" | "className"> }) {
  return <div className="control-edge relative grid justify-items-center rounded-button bg-raised p-5 text-center">
    {preview ?? <Icon className="size-7 text-cobalt" strokeWidth={1.8} aria-hidden="true" />}
    <span className="mt-1.5 max-w-full truncate font-medium">{title}</span>
    <span className="text-xs text-ink-muted">{detail}</span>
    {input && <input {...input} type="file" className="absolute inset-0 cursor-pointer opacity-0 file:cursor-pointer disabled:cursor-not-allowed" />}
  </div>;
}
