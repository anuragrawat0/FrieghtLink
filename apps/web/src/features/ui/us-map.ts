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

/** A lane as a shallow arc. It bows to the left of its direction, so a lane and its return trip never share a line. */
export function lanePath(from: MapPoint, to: MapPoint, bow = 0.2) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const points = [from.x, from.y, (from.x + to.x) / 2 + dy * bow, (from.y + to.y) / 2 - dx * bow, to.x, to.y].map(Math.round);
  return `M${points[0]} ${points[1]}Q${points[2]} ${points[3]} ${points[4]} ${points[5]}`;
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
