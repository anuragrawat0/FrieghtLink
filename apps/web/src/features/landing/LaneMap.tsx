import { cn } from "../../lib/utils";
import { borderPath, coastPath, flowPaths, routeEnd, routePath, routeStart } from "./lane-map-data";

/**
 * The lower 48 with real truck flows behind one illustrative lane. Without `animated` it shows the finished lane.
 * With it, the parts marked data-* start hidden for HeroScene to reveal. Reduced motion always gets the finished lane.
 */
export function LaneMap({ animated, className }: { animated?: boolean; className?: string }) {
  const undrawn = animated && "motion-safe:[stroke-dashoffset:1]";
  const hidden = animated && "motion-safe:opacity-0";
  return <svg viewBox="0 8 975 596" className={cn("block", className)} fill="none" aria-hidden="true">
    <path d={borderPath} className="stroke-night-text/9" strokeWidth="0.8" />
    <path d={coastPath} className="stroke-night-text/32" strokeWidth="1" strokeLinejoin="round" />
    <g className="stroke-cobalt-bright/20" strokeLinecap="round">
      {flowPaths.map(([path, width]) => <path key={path} d={path} strokeWidth={width} />)}
    </g>
    <path d={routePath} pathLength={1} strokeDasharray="1" data-planned className={cn("stroke-night-text/55", undrawn)} strokeWidth="1.5" />
    <path d={routePath} pathLength={1} strokeDasharray="1" data-route className={cn("stroke-cobalt", undrawn)} strokeWidth="4" strokeLinejoin="round" />
    <circle cx={routeStart[0]} cy={routeStart[1]} r="6" className="fill-night stroke-night-text" strokeWidth="3" />
    <rect x={routeEnd[0] - 6} y={routeEnd[1] - 6} width="12" height="12" className="fill-night-text" />
    <g data-truck className={cn(hidden)} transform={`translate(${routeEnd[0]} ${routeEnd[1]})`}>
      {animated && <>
        <rect x="-15" y="-5" width="19" height="10" rx="1.5" className="fill-night-text stroke-night" strokeWidth="1.5" />
        <rect x="5" y="-4.5" width="8" height="9" rx="2.5" className="fill-night-text stroke-night" strokeWidth="1.5" />
      </>}
    </g>
  </svg>;
}
