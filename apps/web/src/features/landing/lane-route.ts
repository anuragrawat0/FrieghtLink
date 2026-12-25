import { lane } from "./LaneMap";

const [startX, startY, bendX, bendY, endX, endY] = lane.match(/\d+/g)!.map(Number);
const samples = 120;

/** Points along the curve with the share of its length covered at each, because the truck moves by length. */
const points = Array.from({ length: samples + 1 }, (_, index) => {
  const [t, rest] = [index / samples, 1 - index / samples];
  return { x: rest * rest * startX + 2 * rest * t * bendX + t * t * endX, y: rest * rest * startY + 2 * rest * t * bendY + t * t * endY, at: 0 };
});
for (let index = 1; index <= samples; index++) points[index].at = points[index - 1].at + Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
const length = points[samples].at;
for (const point of points) point.at /= length;

/** The place on the lane closest to a point, from 0 at Dallas to 1 at New York. */
export function nearestOnLane({ x, y }: { x: number; y: number }) {
  let [best, distance] = [0, Infinity];
  for (let index = 0; index < samples; index++) {
    const [from, to] = [points[index], points[index + 1]];
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const share = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy)));
    const away = Math.hypot(x - from.x - share * dx, y - from.y - share * dy);
    if (away < distance) [best, distance] = [from.at + share * (to.at - from.at), away];
  }
  return best;
}

// From Main.dc.html: the city the truck is near, up to each share of the way.
const cities: [until: number, city: string][] = [
  [0.16, "McAlester, OK"], [0.23, "Fort Smith, AR"], [0.28, "Jonesboro, AR"], [0.34, "Poplar Bluff, MO"], [0.4, "Carbondale, IL"], [0.48, "Evansville, IN"],
  [0.55, "Indianapolis, IN"], [0.61, "Dayton, OH"], [0.7, "Columbus, OH"], [0.78, "Pittsburgh, PA"], [0.85, "Altoona, PA"], [0.9, "Williamsport, PA"], [1, "Scranton, PA"],
];

export function describeStop(at: number) {
  if (at < 0.03) return { place: "Dallas, TX", status: "At pickup", next: "Next: picked up", then: "Starts the live ETA" };
  if (at > 0.97) return { place: "New York, NY", status: "Delivered", next: "Invoice issued", then: "Ready for the shipper to pay" };
  return { place: `Near ${cities.find(([until]) => at < until)![1]}`, status: "In transit", next: "Next: proof of delivery", then: "Issues the invoice instantly" };
}
