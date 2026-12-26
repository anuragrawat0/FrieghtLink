"use client";

import L, { type LatLngTuple } from "leaflet";
import "leaflet/dist/leaflet.css";
import { animate } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/utils";
import { LiveDot } from "../ui/live-dot";
import { travel } from "../ui/motion";

const pickupIcon = L.divIcon({ className: "rounded-full border-2 border-surface bg-ink", iconSize: [12, 12] });
const deliveryIcon = L.divIcon({ className: "rounded-full border-[2.5px] border-ink bg-surface", iconSize: [12, 12] });
const positionIcon = L.divIcon({ className: "rounded-full border-[1.75px] border-cobalt bg-surface", iconSize: [7, 7] });
// Empty: the live dot is rendered into it. Its 7px and its white edge add up to 12. Leaflet sets `display: block` on icons, hence the `!`.
const truckIcon = L.divIcon({ className: "grid! place-items-center text-cobalt", iconSize: [12, 12] });
const still = { interactive: false, lineCap: "round", lineJoin: "round" } as const;

type Layers = { casing: L.Polyline; trail: L.Polyline; ahead: L.Polyline; positions: L.LayerGroup; truck: L.Marker };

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

export default function ShipmentMap({ pickup, delivery, trail, arrived, live, cities, still: tile = false, className }: {
  pickup: LatLngTuple; delivery: LatLngTuple; trail: LatLngTuple[]; arrived: boolean; live: boolean; cities: { pickup: string; delivery: string }; still?: boolean; className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const layers = useRef<Layers>(null);
  const travelled = useRef<number>(null);
  const [truckSpot, setTruckSpot] = useState<HTMLElement>();
  const [pickupLat, pickupLng] = pickup;
  const [deliveryLat, deliveryLng] = delivery;
  const { pickup: pickupCity, delivery: deliveryCity } = cities;
  // Refetches return equal points in new arrays. Compare by value so only a real position moves the truck.
  const path = JSON.stringify([pickup, ...trail, ...(arrived ? [delivery] : [])]);

  useEffect(() => {
    const element = container.current!;
    const start: LatLngTuple = [pickupLat, pickupLng];
    const end: LatLngTuple = [deliveryLat, deliveryLng];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Page scrolling wins until the map is clicked, and one finger scrolls the page on touch screens.
    const map = L.map(element, {
      zoomControl: false, zoomSnap: 0.25, scrollWheelZoom: false, dragging: !tile && !L.Browser.mobile,
      keyboard: !tile, doubleClickZoom: !tile, boxZoom: !tile, touchZoom: !tile, zoomAnimation: !calm, fadeAnimation: !calm,
    });
    if (!tile) L.control.zoom({ position: "bottomleft" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    if (!tile) map.on("click focus", () => map.scrollWheelZoom.enable()).on("blur mouseout", () => map.scrollWheelZoom.disable());

    const ahead = L.polyline([], { ...still, className: "stroke-route-ahead", weight: 3, dashArray: "1 8" }).addTo(map);
    const casing = L.polyline([], { ...still, className: "stroke-surface", weight: 8 }).addTo(map);
    const trailLine = L.polyline([], { ...still, className: "stroke-cobalt", weight: 4.5 }).addTo(map);
    const positions = L.layerGroup().addTo(map);
    const label: L.TooltipOptions = { permanent: true, direction: "bottom", offset: [0, 4], className: "map-label" };
    const from = L.marker(start, { icon: pickupIcon, alt: `Pickup, ${pickupCity}`, keyboard: false }).addTo(map);
    const to = L.marker(end, { icon: deliveryIcon, alt: `Delivery, ${deliveryCity}`, keyboard: false }).addTo(map);
    // The map tiles already name the cities.
    if (!tile) { from.bindTooltip("Pickup", label); to.bindTooltip("Delivery", label); }
    const truck = L.marker(start, { icon: truckIcon, alt: "Latest position", keyboard: false, zIndexOffset: 1_000 }).addTo(map);

    // The map refits when its width changes, until someone moves it themselves.
    let fitting = false;
    let moved = false;
    const fit = () => {
      if (moved) return;
      const side = Math.min(96, element.clientWidth * 0.15);
      fitting = true;
      map.fitBounds([start, end], { paddingTopLeft: [side, tile ? 32 : 56], paddingBottomRight: [side, tile ? 36 : 72], maxZoom: 12, animate: false });
      fitting = false;
    };
    fit();
    // Leaflet makes the elements of its markers once the map has a view.
    setTruckSpot(truck.getElement());
    map.on("zoomstart dragstart", () => { if (!fitting) moved = true; });
    // A longer timeline only makes the card taller. Then the route stays where it is and more map shows below it.
    let width = element.clientWidth;
    const resize = new ResizeObserver(() => {
      map.invalidateSize({ animate: false, pan: false });
      if (element.clientWidth !== width) { width = element.clientWidth; fit(); }
    });
    resize.observe(element);
    layers.current = { casing, trail: trailLine, ahead, positions, truck };
    travelled.current = null;
    return () => { resize.disconnect(); map.remove(); layers.current = null; };
  }, [pickupLat, pickupLng, deliveryLat, deliveryLng, pickupCity, deliveryCity, tile]);

  useEffect(() => {
    const points: LatLngTuple[] = JSON.parse(path);
    const marks = lengths(points);
    const total = marks.at(-1)!;
    const { casing, trail: trailLine, ahead, positions, truck } = layers.current!;

    positions.clearLayers();
    for (const point of points.slice(1, -1)) L.marker(point, { icon: positionIcon, interactive: false, keyboard: false, alt: "" }).addTo(positions);

    function draw(distance: number) {
      travelled.current = distance;
      const covered = pathUpTo(points, marks, distance);
      const here = covered.at(-1)!;
      casing.setLatLngs(covered);
      trailLine.setLatLngs(covered);
      truck.setLatLng(here);
      ahead.setLatLngs([here, [deliveryLat, deliveryLng]]);
    }
    const from = travelled.current;
    if (from === null || from >= total || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(total);
      return;
    }
    const drive = animate(from, total, { ...travel, onUpdate: draw });
    return () => drive.stop();
  }, [path, pickupLat, pickupLng, deliveryLat, deliveryLng, pickupCity, deliveryCity, tile]);

  return <><div ref={container} role="region" aria-label={`Map of the route from ${pickupCity} to ${deliveryCity}`}
    className={cn("isolate [&_.leaflet-tile-pane]:brightness-[1.12] [&_.leaflet-tile-pane]:contrast-[0.82] [&_.leaflet-tile-pane]:grayscale", className)} />
    {truckSpot && createPortal(<LiveDot still={!live} />, truckSpot)}</>;
}
