import { cn } from "../../lib/utils";
import { lanePath, project, usMap } from "../ui/us-map";
import { distanceKm, formatDrive, formatKm } from "./distance";
import type { City } from "./types";

/** The lane on a dark map, with straight-line estimates. Works with neither, one or both cities known. `still` shows the line without drawing it in. */
export function RoutePreview({ pickup, delivery, still, className }: { pickup?: City; delivery?: City; still?: boolean; className?: string }) {
  const [from, to] = [pickup, delivery].map((city) => city && project(city[2], city[3]));
  const same = Boolean(pickup && delivery && pickup[2] === delivery[2] && pickup[3] === delivery[3]);
  const both = pickup && delivery && from && to && !same ? { from, to, km: distanceKm([pickup[2], pickup[3]], [delivery[2], delivery[3]]) } : undefined;

  const [dx, dy] = both ? [Math.abs(both.from.x - both.to.x), Math.abs(both.from.y - both.to.y)] : [0, 0];
  const width = both ? Math.max(dx * 1.7, dy * 1.9, 240) : usMap.width;
  const zoom = both ? width / 480 : 2.4;
  const box = both ? [(both.from.x + both.to.x - width) / 2, (both.from.y + both.to.y) / 2 - width * 0.42, width, width * 0.84] : [0, 0, usMap.width, usMap.height];
  const title = both ? `${pickup![0]} to ${delivery![0]}` : same ? "Pick two different cities" : pickup ? `${pickup[0]} to anywhere` : delivery ? `Anywhere to ${delivery[0]}` : "Your route appears here";
  const line = both && lanePath(both.from, both.to);

  return <section aria-label="Route preview" className={cn("on-night relative flex min-w-0 flex-col overflow-hidden rounded-xl", className)}>
    <div className="relative min-h-60 flex-1 sm:min-h-75">
      <svg viewBox={box.map((value) => value.toFixed(0)).join(" ")} role="img" fill="none"
        aria-label={both ? `Route from ${title}` : "Map of the United States"} className="absolute inset-0 size-full">
        <image href={usMap.src} width={usMap.width} height={usMap.height} />
        {line && <path key={line} d={line} pathLength={1} strokeDasharray="1" strokeWidth={4 * zoom} strokeLinecap="round" className={cn("stroke-cobalt-bright", !still && "motion-safe:animate-draw")} />}
        {from && <circle cx={from.x} cy={from.y} r={8 * zoom} strokeWidth={3 * zoom} className="fill-cobalt stroke-surface" />}
        {to && !same && <circle cx={to.x} cy={to.y} r={8 * zoom} strokeWidth={4 * zoom} className="fill-night stroke-surface" />}
      </svg>
    </div>
    <div className="relative p-6">
      <p className="text-lg leading-[1.2] font-medium tracking-[-0.025em]" aria-live="polite">{title}</p>
      <dl className="mt-4 flex flex-wrap gap-x-9 gap-y-4">
        {[["Straight-line distance", both ? formatKm(both.km) : "Not set"], ["Estimated drive", both ? formatDrive(both.km) : "Not set"]].map(([label, value]) => <div key={label}>
          <dt className="text-xs text-night-muted">{label}</dt><dd className="mt-0.5 font-medium tabular-nums">{value}</dd>
        </div>)}
      </dl>
    </div>
  </section>;
}
