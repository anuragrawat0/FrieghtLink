"use client";

import L, { type LatLngTuple } from "leaflet";
import "leaflet/dist/leaflet.css";
import { animate } from "motion/react";
import { useEffect, useRef } from "react";
import { cn } from "../../lib/utils";
import { easeSoft } from "../ui/motion";

const pickupIcon = L.divIcon({ className: "rounded-full border-[3px] border-ink bg-surface", iconSize: [16, 16] });
const deliveryIcon = L.divIcon({ className: "border-2 border-surface bg-ink shadow-hover", iconSize: [16, 16] });
const truckIcon = L.divIcon({
  className: "grid! place-items-center rounded-full border-2 border-surface bg-cobalt text-surface shadow-overlay", iconSize: [32, 32],
  html: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2m10 0H9m10 0h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
    <circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`,
});

type Layers = { trail: L.Polyline; truck: L.Marker };

function lengths(points: LatLngTuple[]) {
  let total = 0;
  return points.map(([latitude, longitude], index) => {
    const previous = points[index - 1];
    if (previous) total += Math.hypot(latitude - previous[0], longitude - previous[1]);
    return total;
  });
}

/** The part of the path covered after travelling `distance` along it. */
function pathUpTo(points: LatLngTuple[], marks: number[], distance: number): LatLngTuple[] {
  const next = marks.findIndex((mark) => mark > distance);
  if (next < 1) return points;
  const [from, to] = [points[next - 1], points[next]];
  const share = (distance - marks[next - 1]) / (marks[next] - marks[next - 1]);
  return [...points.slice(0, next), [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]];
}

export default function ShipmentMap({ pickup, delivery, trail, arrived, labels, className }: {
  pickup: LatLngTuple; delivery: LatLngTuple; trail: LatLngTuple[]; arrived: boolean; labels: { pickup: string; delivery: string }; className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const layers = useRef<Layers>(null);
  const travelled = useRef(0);
  const [pickupLat, pickupLng] = pickup;
  const [deliveryLat, deliveryLng] = delivery;
  const { pickup: pickupLabel, delivery: deliveryLabel } = labels;
  // Refetches return equal points in new arrays. Compare by value so only a real position moves the truck.
  const path = JSON.stringify([pickup, ...trail, ...(arrived ? [delivery] : [])]);

  useEffect(() => {
    const element = container.current!;
    const start: LatLngTuple = [pickupLat, pickupLng];
    const end: LatLngTuple = [deliveryLat, deliveryLng];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Page scrolling wins until the map is clicked, and one finger scrolls the page on touch screens.
    const map = L.map(element, {
      zoomControl: false, zoomSnap: 0.25, scrollWheelZoom: false, dragging: !L.Browser.mobile, zoomAnimation: !calm, fadeAnimation: !calm,
    });
    L.control.zoom({ position: "topright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.on("click focus", () => map.scrollWheelZoom.enable()).on("blur mouseout", () => map.scrollWheelZoom.disable());

    L.polyline([start, end], { className: "stroke-ink/45", weight: 1.5, dashArray: "2 6", interactive: false }).addTo(map);
    const trailLine = L.polyline([], { className: "stroke-cobalt", weight: 4, interactive: false }).addTo(map);
    L.marker(start, { icon: pickupIcon, alt: `Pickup, ${pickupLabel}`, keyboard: false }).addTo(map)
      .bindTooltip(pickupLabel, { permanent: true, direction: "top", offset: [0, -13], className: "map-label" });
    L.marker(end, { icon: deliveryIcon, alt: `Delivery, ${deliveryLabel}`, keyboard: false }).addTo(map)
      .bindTooltip(deliveryLabel, { permanent: true, direction: "top", offset: [0, -13], className: "map-label" });
    const truck = L.marker(start, { icon: truckIcon, alt: "Latest position", keyboard: false, zIndexOffset: 1_000 }).addTo(map);

    const fit = () => {
      const side = Math.min(90, element.clientWidth * 0.16);
      map.fitBounds([start, end], { paddingTopLeft: [side, 56], paddingBottomRight: [side, 56], maxZoom: 12, animate: false });
    };
    fit();
    const resize = new ResizeObserver(() => { map.invalidateSize({ animate: false }); fit(); });
    resize.observe(element);
    layers.current = { trail: trailLine, truck };
    travelled.current = 0;
    return () => { resize.disconnect(); map.remove(); layers.current = null; };
  }, [pickupLat, pickupLng, deliveryLat, deliveryLng, pickupLabel, deliveryLabel]);

  useEffect(() => {
    const points: LatLngTuple[] = JSON.parse(path);
    const marks = lengths(points);
    const total = marks.at(-1)!;

    function draw(distance: number) {
      travelled.current = distance;
      const covered = pathUpTo(points, marks, distance);
      layers.current?.trail.setLatLngs(covered);
      layers.current?.truck.setLatLng(covered.at(-1)!);
    }
    if (travelled.current >= total || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(total);
      return;
    }
    const drive = animate(travelled.current, total, { duration: 1.1, ease: easeSoft, onUpdate: draw });
    return () => drive.stop();
  }, [path, pickupLat, pickupLng, deliveryLat, deliveryLng, pickupLabel, deliveryLabel]);

  return <div ref={container} role="region" aria-label="Shipment map"
    className={cn("isolate [&_.leaflet-tile-pane]:brightness-[1.12] [&_.leaflet-tile-pane]:contrast-[0.82] [&_.leaflet-tile-pane]:grayscale", className)} />;
}
