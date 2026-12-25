// Builds src/features/landing/lane-map-data.ts from two public datasets.
//
//   node apps/web/scripts/build-lane-map.mjs <states-albers-10m.json>
//
// State outlines: us-atlas@3 states-albers-10m.json (U.S. Census Bureau, public domain),
// already projected with Albers USA onto a 975 × 610 canvas.
// Truck flows: the FAF6 2022 file bundled with the API's analytics module.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const [atlasPath] = process.argv.slice(2);
if (!atlasPath) throw new Error("Pass the path to us-atlas states-albers-10m.json.");

const atlas = JSON.parse(readFileSync(atlasPath, "utf8"));
const faf = JSON.parse(readFileSync(new URL("../../api/src/modules/analytics/data/faf-truck-lanes.json", import.meta.url), "utf8"));
const outsideMap = new Set(["Alaska", "Hawaii", "Puerto Rico", "American Samoa", "Guam",
  "Commonwealth of the Northern Mariana Islands", "United States Virgin Islands"]);
const codes = {
  Alabama: "AL", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE",
  "District of Columbia": "DC", Florida: "FL", Georgia: "GA", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA",
  Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI",
  Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH",
  "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH",
  Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
  Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV",
  Wisconsin: "WI", Wyoming: "WY",
};

const { scale, translate } = atlas.transform;
const arcs = atlas.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
  });
});

function offLine([x, y], [ax, ay], [bx, by]) {
  const length = Math.hypot(bx - ax, by - ay);
  return length ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length : Math.hypot(x - ax, y - ay);
}

// Douglas–Peucker. The hero is about 1:1 with the canvas, so sub-pixel detail is wasted bytes.
function simplify(points, tolerance = 0.9) {
  if (points.length < 3) return points;
  let farthest = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const distance = offLine(points[i], points[0], points.at(-1));
    if (distance > farthest) [farthest, index] = [distance, i];
  }
  if (farthest <= tolerance) return [points[0], points.at(-1)];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

const statesByArc = new Map();
const centers = new Map();
for (const { arcs: shape, type, properties: { name } } of atlas.objects.states.geometries) {
  if (outsideMap.has(name)) continue;
  const polygons = type === "Polygon" ? [shape] : shape;
  let best = { area: 0 };
  for (const [outer, ...holes] of polygons) {
    for (const index of [outer, ...holes].flat()) {
      const key = index < 0 ? ~index : index;
      statesByArc.set(key, [...(statesByArc.get(key) ?? []), codes[name]]);
    }
    const ring = outer.flatMap((index) => index < 0 ? arcs[~index].toReversed() : arcs[index]);
    let area = 0;
    let cx = 0;
    let cy = 0;
    ring.forEach(([x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      const cross = x * ny - nx * y;
      area += cross;
      cx += (x + nx) * cross;
      cy += (y + ny) * cross;
    });
    if (Math.abs(area) > best.area) best = { area: Math.abs(area), center: [cx / (3 * area), cy / (3 * area)] };
  }
  centers.set(codes[name], best.center);
}

const round = (value) => Math.round(value * 10) / 10;
function pathFor(keys, tolerance) {
  return keys.map((key) => simplify(arcs[key], tolerance))
    .filter((points) => points.length > 1 && !points.every(([x, y]) => Math.hypot(x - points[0][0], y - points[0][1]) < 2.5))
    .map((points) => `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}`).join("");
}
const borderKeys = [...statesByArc].filter(([, states]) => states.length > 1).map(([key]) => key);
const coastKeys = [...statesByArc].filter(([, states]) => states.length === 1).map(([key]) => key);

const neighbours = new Set(borderKeys.flatMap((key) => {
  const [a, b] = statesByArc.get(key);
  return [`${a}${b}`, `${b}${a}`];
}));

const flows = faf.lanes
  .filter(({ o, d }) => o !== d && centers.has(o) && centers.has(d) && !neighbours.has(o + d))
  .sort((a, b) => b.kt - a.kt)
  .slice(0, 80);
const flowPaths = flows.map(({ o, d, kt }) => {
  const [x1, y1] = centers.get(o);
  const [x2, y2] = centers.get(d);
  // Bow each lane to one side so the two directions of a pair stay separate.
  const bend = 0.14;
  const cx = (x1 + x2) / 2 + (y2 - y1) * bend;
  const cy = (y1 + y2) / 2 - (x2 - x1) * bend;
  return [`M${round(x1)} ${round(y1)}Q${round(cx)} ${round(cy)} ${round(x2)} ${round(y2)}`, round(0.5 + 2.2 * Math.sqrt(kt / flows[0].kt))];
});

// Albers USA lower-48 projection with the same constants us-atlas used.
function project(latitude, longitude) {
  const radians = Math.PI / 180;
  const [s0, s1] = [Math.sin(29.5 * radians), Math.sin(45.5 * radians)];
  const n = (s0 + s1) / 2;
  const c = 1 + s0 * (2 * n - s0);
  const r0 = Math.sqrt(c) / n;
  const raw = (lambda, phi) => {
    const r = Math.sqrt(c - 2 * n * Math.sin(phi)) / n;
    return [r * Math.sin(lambda * n), r0 - r * Math.cos(lambda * n)];
  };
  const [x, y] = raw((longitude + 96) * radians, latitude * radians);
  const [ox, oy] = raw(-0.6 * radians, 38.7 * radians);
  return [round(487.5 + 1300 * (x - ox)), round(305 - 1300 * (y - oy))];
}

// Denver to Atlanta by interstate: I-70, I-57, I-24, I-75.
const route = [
  [39.7392, -104.9903], [39.2639, -103.6922], [39.3508, -101.7102], [38.8792, -99.3268], [38.8403, -97.6114],
  [39.0473, -95.6752], [39.0997, -94.5786], [38.9517, -92.3341], [38.627, -90.1994], [38.3173, -88.9031],
  [37.0834, -88.6001], [36.1627, -86.7816], [35.0456, -85.3097], [33.749, -84.388],
].map(([latitude, longitude]) => project(latitude, longitude));

// Catmull-Rom through the waypoints, as cubic Béziers.
const routePath = route.slice(0, -1).reduce((path, p1, i) => {
  const p0 = route[i - 1] ?? p1;
  const p2 = route[i + 1];
  const p3 = route[i + 2] ?? p2;
  const control = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
  return `${path}C${control.map(round).join(" ")} ${p2.join(" ")}`;
}, `M${route[0].join(" ")}`);

const interstate = faf.lanes.filter(({ o, d }) => o !== d);
const topLanes = interstate.toSorted((a, b) => b.kt - a.kt).slice(0, 6)
  .map(({ o, d, kt, top }) => ({ from: o, to: d, tons: Math.round(kt * 1_000), commodity: top }));

const output = `// Generated by scripts/build-lane-map.mjs. Do not edit by hand.
// Outlines: U.S. Census Bureau via us-atlas. Flows: U.S. DOT BTS, FAF6, base year 2022.

export const coastPath = ${JSON.stringify(pathFor(coastKeys, 0.9))};
export const borderPath = ${JSON.stringify(pathFor(borderKeys, 0.7))};

/** The ${flowPaths.length} heaviest truck flows between states that share no border: [path, stroke width]. */
export const flowPaths: readonly (readonly [string, number])[] = ${JSON.stringify(flowPaths)};

export const routePath = ${JSON.stringify(routePath)};
export const routeStart = ${JSON.stringify(route[0])} as const;
export const routeEnd = ${JSON.stringify(route.at(-1))} as const;

export const fafSummary = {
  stateLanes: ${faf.lanes.length},
  interstateTons: ${Math.round(interstate.reduce((sum, { kt }) => sum + kt, 0) * 1_000)},
  interstateValueUsd: ${Math.round(interstate.reduce((sum, { musd }) => sum + musd, 0)) * 1_000_000},
};

export const topLanes = ${JSON.stringify(topLanes, null, 2)};
`;
const target = fileURLToPath(new URL("../src/features/landing/lane-map-data.ts", import.meta.url));
writeFileSync(target, output);
console.log(`${target}: ${output.length} bytes, start ${route[0]}, end ${route.at(-1)}`);
console.log(flows.slice(0, 8).map(({ o, d, kt }) => `${o}-${d} ${kt}`).join(", "));
