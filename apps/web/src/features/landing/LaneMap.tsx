import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import dots from "../ui/us-dots.svg";

export const lane = "M713 606Q930 380 1235 303";
const otherLanes = ["M525 382Q720 280 923 317", "M751 699Q900 660 1026 558", "M525 382Q640 460 713 606", "M923 317Q1100 210 1287 238"];
const otherStops = [[525, 382], [751, 699], [1026, 558], [923, 317], [1287, 238]];

export const truckStyle = (at: number) => ({ offsetPath: `path("${lane}")`, offsetDistance: `${at * 100}%`, offsetRotate: "auto" });

export function TruckBody() {
  return <g className="fill-night-text"><rect x="-29" y="-12" width="35" height="24" rx="4" /><path d="M10-11h9q3.5 0 5.5 3l4 8-4 8q-2 3-5.5 3h-9z" /></g>;
}

/**
 * An illustrative Dallas to New York lane, driven as far as `at` (0 to 1). `truck` replaces the still truck with one
 * that can be moved. `animated` hides the driven part until Hero plays it in. Reduced motion gets the finished picture.
 */
export function LaneMap({ at = 0.638, truck, animated, className, children }: { at?: number; truck?: ReactNode; animated?: boolean; className?: string; children?: ReactNode }) {
  return <div className={cn("aspect-[1440/860]", className)}>
    <img src={dots.src} alt="" width={1440} height={860} className="fade-left absolute inset-0 size-full" />
    {/* Browsers only honour touch-action on the outer svg, not on the shapes inside it. */}
    <svg viewBox="0 0 1440 860" role={truck ? "group" : "img"} aria-label="A truck lane drawn from Dallas to New York" className={cn("absolute inset-0 size-full overflow-visible", truck && "touch-pan-y touch-pinch-zoom")} fill="none">
      <g className="stroke-night-lane" strokeWidth="1.6">{otherLanes.map((path) => <path key={path} d={path} />)}</g>
      <g className="fill-marker">{otherStops.map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" />)}</g>
      <g strokeWidth="3.5" strokeLinecap="round">
        <path d={lane} className="stroke-cobalt-bright/30" />
        <path d={lane} data-route pathLength={1} strokeDasharray={`${at} 1`} className={cn("stroke-cobalt-bright", animated && "motion-safe:[stroke-dashoffset:1]")} />
      </g>
      <g className="stroke-night-text">
        <circle cx="713" cy="606" r="15" className="fill-cobalt-bright/22 stroke-none" /><circle cx="713" cy="606" r="7" className="fill-night-text stroke-none" />
        <circle cx="1235" cy="303" r="15" className="fill-cobalt-bright/22 stroke-none" /><circle cx="1235" cy="303" r="7" className="fill-night" strokeWidth="3.5" />
      </g>
      {truck ?? <g style={truckStyle(at)}><TruckBody /></g>}
      <g className="pointer-events-none fill-track text-[2.125rem] font-medium lg:text-[1.1875rem]"><text x="738" y="634">Dallas</text><text x="1254" y="297">New York</text></g>
    </svg>
    {children}
  </div>;
}
