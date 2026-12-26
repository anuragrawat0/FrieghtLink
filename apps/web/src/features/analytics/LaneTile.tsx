import { cn } from "../../lib/utils";
import { frameOf, lanePath, lanePoints, onMap, project, usMap, type MapPoint } from "../ui/us-map";
import { formatCount, type LaneRow } from "./report";

type Stop = { name: string; at: MapPoint };
type Label = Stop & { x: number; y: number; anchor: "start" | "middle" | "end" };
/** A lane line as points along it, with half its width. */
type Line = { points: MapPoint[]; reach: number };
type Box = [left: number, top: number, right: number, bottom: number];

/** Puts each city name on the first side of its dot that is clear of lane lines and other names. One that fits nowhere is left out, and the table still lists it. */
function placeLabels(stops: Stop[], lines: Line[], size: number, frame: ReturnType<typeof frameOf>): Label[] {
  const dot = 9 * frame.width / usMap.width;
  const taken: Box[] = stops.map(({ at: { x, y } }) => [x - dot, y - dot, x + dot, y + dot]);
  const gap = size * 0.7;
  return stops.flatMap((stop) => {
    const { x, y } = stop.at;
    const width = stop.name.length * size * 0.56;
    const [middle, above, below, near] = [y + size * 0.35, y - gap, y + gap + size * 0.75, gap * 0.6];
    const sides: [Label["anchor"], number, number][] = [["start", x + gap, middle], ["end", x - gap, middle], ["middle", x, above], ["middle", x, below],
      ["start", x + near, below], ["end", x - near, below], ["start", x + near, above], ["end", x - near, above]];
    for (const [anchor, left, base] of sides) {
      const start = anchor === "start" ? left : anchor === "end" ? left - width : left - width / 2;
      const box: Box = [start, base - size * 0.85, start + width, base + size * 0.25];
      if (box[0] < frame.x || box[2] > frame.x + frame.width || box[1] < frame.y || box[3] > frame.y + frame.height) continue;
      if (taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
      if (lines.some(({ points, reach }) => points.some((point) => point.x > box[0] - reach && point.x < box[2] + reach && point.y > box[1] - reach && point.y < box[3] + reach))) continue;
      taken.push(box);
      return [{ ...stop, anchor, x: left, y: base }];
    }
    return [];
  });
}

/** `still` shows the lanes without drawing them in. */
export function LaneTile({ lanes, shipments, still, className }: { lanes: LaneRow[]; shipments: number; still?: boolean; className?: string }) {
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
  const widthOf = (lane: LaneRow) => unit * (2 + 6.6 * lane.shipments / busiest);
  const lines = drawn.map(({ lane, from, to }) => ({ points: lanePoints(from, to), reach: widthOf(lane) / 2 }));
  const summary = drawn[0] ? `${drawn.length === 1 ? "One lane" : `${drawn.length} lanes`}. ${drawn[0].lane.from} to ${drawn[0].lane.to} is the busiest.` : "No lanes on the map.";

  return <section aria-label="Lanes on the map" className={cn("on-night flex min-w-0 flex-col overflow-hidden rounded-xl", className)}>
    <div className="px-6 pt-5.5">
      <h2 className="text-sm font-medium text-night-muted">Delivered shipments</h2>
      <p className="text-[4rem] leading-[1.05] font-semibold tracking-[-0.045em] tabular-nums">{formatCount(shipments)}</p>
      <p className="text-sm text-night-muted">{lanes.length === 1 ? "1 lane" : `${lanes.length} lanes, line weight shows volume`}</p>
      {skipped > 0 && <p className="text-sm text-night-muted">{skipped} {skipped === 1 ? "lane is" : "lanes are"} not on the map. {skipped === 1 ? "It is" : "They are"} in the table below.</p>}
    </div>
    <svg viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} role="img" aria-label={summary} fill="none" className="mt-auto w-full pt-4">
      <image href={usMap.src} width={usMap.width} height={usMap.height} className="brightness-115" />
      {drawn.map(({ lane, from, to }, index) => <path key={lane.id} d={lanePath(from, to)} pathLength={1} strokeDasharray="1" strokeLinecap="round" strokeWidth={widthOf(lane)}
        className={cn(!still && "motion-safe:animate-draw", index ? "stroke-[#8fb6ff]/75" : "stroke-cobalt-bright")} style={{ animationDelay: `${Math.min(index, 8) * 110}ms` }}>
        <title>{`${lane.from} to ${lane.to}, ${formatCount(lane.shipments)} delivered`}</title>
      </path>)}
      {stops.map(({ name, at }) => <circle key={`${name}${at.x}`} cx={at.x} cy={at.y} r={7 * unit} strokeWidth={3.5 * unit} className="fill-night stroke-night-text" />)}
      {/* Names keep a readable size on a phone, where the map is much smaller and fewer of them fit. */}
      {[{ size: 30 * unit, when: "max-sm:hidden" }, { size: 54 * unit, when: "sm:hidden" }].map(({ size, when }) => <g key={when} aria-hidden="true" fontSize={size} strokeWidth={size / 5} className={cn("fill-track stroke-night font-medium [paint-order:stroke]", when)} strokeLinejoin="round">
        {placeLabels(stops, lines, size, frame).map(({ name, x, y, anchor }) => <text key={`${name}${x}`} x={x} y={y} textAnchor={anchor}>{name}</text>)}
      </g>)}
    </svg>
  </section>;
}
