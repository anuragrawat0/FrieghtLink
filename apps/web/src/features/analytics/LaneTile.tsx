import { cn } from "../../lib/utils";
import { frameOf, lanePath, onMap, project, usMap, type MapPoint } from "../ui/us-map";
import { formatCount, type LaneRow } from "./report";

type Stop = { name: string; at: MapPoint };
type Label = Stop & { x: number; y: number; anchor: "start" | "middle" | "end" };
type Box = [left: number, top: number, right: number, bottom: number];

/** Puts each city name on the first free side of its dot. A name that fits nowhere is left out, and the table still lists it. */
function placeLabels(stops: Stop[], size: number, frame: ReturnType<typeof frameOf>): Label[] {
  const dot = 9 * frame.width / usMap.width;
  const taken: Box[] = stops.map(({ at: { x, y } }) => [x - dot, y - dot, x + dot, y + dot]);
  const gap = size * 0.7;
  return stops.flatMap((stop) => {
    const { x, y } = stop.at;
    const width = stop.name.length * size * 0.56;
    const sides: [Label["anchor"], number, number][] = [["start", x + gap, y + size * 0.35], ["end", x - gap, y + size * 0.35], ["middle", x, y - gap], ["middle", x, y + gap + size * 0.75]];
    for (const [anchor, left, base] of sides) {
      const start = anchor === "start" ? left : anchor === "end" ? left - width : left - width / 2;
      const box: Box = [start, base - size * 0.85, start + width, base + size * 0.25];
      if (box[0] < frame.x || box[2] > frame.x + frame.width || box[1] < frame.y || box[3] > frame.y + frame.height) continue;
      if (taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
      taken.push(box);
      return [{ ...stop, anchor, x: left, y: base }];
    }
    return [];
  });
}

export function LaneTile({ lanes, shipments, className }: { lanes: LaneRow[]; shipments: number; className?: string }) {
  const drawn = lanes.flatMap((lane) => {
    if (!lane.fromCity || !lane.toCity) return [];
    const [from, to] = [project(lane.fromCity[2], lane.fromCity[3]), project(lane.toCity[2], lane.toCity[3])];
    return onMap(from) && onMap(to) ? [{ lane, from, to }] : [];
  });
  const skipped = lanes.length - drawn.length;
  const busiest = Math.max(...drawn.map(({ lane }) => lane.shipments));
  const stops = [...new Map(drawn.flatMap(({ lane, from, to }): [string, Stop][] => [[`${lane.to}, ${lane.toRegion}`, { name: lane.to, at: to }], [`${lane.from}, ${lane.fromRegion}`, { name: lane.from, at: from }]])).values()];
  const frame = frameOf(stops.map(({ at }) => at));
  // Marks and names keep their size on screen however far the map is zoomed in.
  const unit = frame.width / usMap.width;
  const summary = drawn[0] ? `${drawn.length === 1 ? "One lane" : `${drawn.length} lanes`}. ${drawn[0].lane.from} to ${drawn[0].lane.to} is the busiest.` : "No lanes on the map.";

  return <section aria-label="Lanes on the map" className={cn("on-night flex min-w-0 flex-col overflow-hidden rounded-xl", className)}>
    <div className="px-6 pt-5.5">
      <h2 className="text-sm font-medium text-night-muted">Delivered shipments</h2>
      <p className="text-[4rem] leading-[1.05] font-semibold tracking-[-0.045em] tabular-nums">{formatCount(shipments)}</p>
      <p className="text-sm text-night-muted">{lanes.length === 1 ? "1 lane" : `${lanes.length} lanes, line weight shows volume`}</p>
      {skipped > 0 && <p className="text-sm text-night-muted">{skipped} {skipped === 1 ? "lane is" : "lanes are"} not on the map. {skipped === 1 ? "It is" : "They are"} in the table below.</p>}
    </div>
    <svg viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} role="img" aria-label={summary} fill="none" className="mt-auto w-full pt-4">
      <image href={usMap.src} width={usMap.width} height={usMap.height} opacity={0.55} />
      {drawn.map(({ lane, from, to }, index) => <path key={lane.id} d={lanePath(from, to)} pathLength={1} strokeDasharray="1" strokeLinecap="round" strokeWidth={unit * (2 + 6.6 * lane.shipments / busiest)}
        className={cn("motion-safe:animate-draw", index ? "stroke-[#8fb6ff]/75" : "stroke-cobalt-bright")} style={{ animationDelay: `${Math.min(index, 8) * 110}ms` }}>
        <title>{`${lane.from} to ${lane.to}, ${formatCount(lane.shipments)} delivered`}</title>
      </path>)}
      {stops.map(({ name, at }) => <circle key={`${name}${at.x}`} cx={at.x} cy={at.y} r={7 * unit} strokeWidth={3.5 * unit} className="fill-night stroke-night-text" />)}
      {/* Names keep a readable size on a phone, where the map is much smaller and fewer of them fit. */}
      {[{ size: 30 * unit, when: "max-sm:hidden" }, { size: 54 * unit, when: "sm:hidden" }].map(({ size, when }) => <g key={when} aria-hidden="true" fontSize={size} strokeWidth={size / 5} className={cn("fill-track stroke-night font-medium [paint-order:stroke]", when)} strokeLinejoin="round">
        {placeLabels(stops, size, frame).map(({ name, x, y, anchor }) => <text key={`${name}${x}`} x={x} y={y} textAnchor={anchor}>{name}</text>)}
      </g>)}
    </svg>
  </section>;
}
