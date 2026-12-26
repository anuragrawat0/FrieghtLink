import dots from "./us-dots.svg";

export const usMap = { src: dots.src as string, width: 1440, height: 860 };

const radians = Math.PI / 180;
const [south, north, centre] = [29.5, 45.5, -96].map((degrees) => degrees * radians);
const cone = (Math.sin(south) + Math.sin(north)) / 2;
const constant = Math.cos(south) ** 2 + 2 * cone * Math.sin(south);

/** Places a coordinate on us-dots.svg, which is an Albers equal-area drawing of the lower 48 states. */
export function project(latitude: number, longitude: number) {
  const radius = Math.sqrt(constant - 2 * cone * Math.sin(latitude * radians)) / cone;
  const angle = cone * (longitude * radians - centre);
  return { x: 733.86 + 1752.2 * radius * Math.sin(angle), y: -1822 + 1751.5 * radius * Math.cos(angle) };
}

export type MapPoint = ReturnType<typeof project>;

/** False for Anchorage and Honolulu, which are not part of the drawing. */
export function onMap({ x, y }: MapPoint) {
  return x > 0 && x < usMap.width && y > 0 && y < usMap.height;
}

/** Where a lane bends. It bows to the left of its direction, so a lane and its return trip never share a line. */
function bend(from: MapPoint, to: MapPoint, bow: number): MapPoint {
  return { x: (from.x + to.x) / 2 + (to.y - from.y) * bow, y: (from.y + to.y) / 2 - (to.x - from.x) * bow };
}

/** A lane as a shallow arc. */
export function lanePath(from: MapPoint, to: MapPoint, bow = 0.2) {
  const [x1, y1, x2, y2, x3, y3] = [from, bend(from, to, bow), to].flatMap(({ x, y }) => [Math.round(x), Math.round(y)]);
  return `M${x1} ${y1}Q${x2} ${y2} ${x3} ${y3}`;
}

/** Points along the same arc, close enough together to tell what the line runs through. */
export function lanePoints(from: MapPoint, to: MapPoint, bow = 0.2, steps = 120): MapPoint[] {
  const via = bend(from, to, bow);
  return Array.from({ length: steps + 1 }, (_, step) => {
    const t = step / steps;
    const along = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t ** 2 * c;
    return { x: along(from.x, via.x, to.x), y: along(from.y, via.y, to.y) };
  });
}

/** The part of the map that holds every point, with room for names around them, in the drawing's own proportions. */
export function frameOf(points: MapPoint[]) {
  if (!points.length) return { x: 0, y: 0, width: usMap.width, height: usMap.height };
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const ratio = usMap.width / usMap.height;
  const width = Math.min(usMap.width, Math.max(520, (right - left) * 1.6, (bottom - top) * 1.6 * ratio));
  const height = width / ratio;
  const inside = (value: number, room: number) => Math.max(0, Math.min(room, value));
  return { x: inside((left + right - width) / 2, usMap.width - width), y: inside((top + bottom - height) / 2, usMap.height - height), width, height };
}
