"use client";

import { useState } from "react";
import { Button } from "../../components/ui/button";
import { nearestCity } from "../loads/cities";
import { LocalTime } from "../ui/presentation";
import { Timeline, type TimelineItem } from "../ui/timeline";
import { checkpointLabels, type Checkpoint } from "./types";

const stops = ["ASSIGNED", "PICKUP_ARRIVAL", "PICKED_UP", "DELIVERY_ARRIVAL", "DELIVERED"] as const;
const recentPositions = 3;

export function ShipmentTimeline({ checkpoints }: { checkpoints: Checkpoint[] }) {
  const [expanded, setExpanded] = useState(false);
  const positions = checkpoints.filter(({ kind }) => kind === "GPS");
  const earlier = new Set(positions.slice(0, -recentPositions).map(({ id }) => id));
  const last = checkpoints.at(-1);

  const items = checkpoints.flatMap((checkpoint): TimelineItem[] => {
    const { id, kind, occurredAt, latitude, longitude } = checkpoint;
    const toggle: TimelineItem[] = positions.length > recentPositions && checkpoint === positions[0] ? [{
      key: "earlier-positions", minor: true, quiet: true, state: "done",
      title: <Button variant="link" size="inline" className="text-sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Show recent positions only" : `Show ${earlier.size} earlier ${earlier.size === 1 ? "position" : "positions"}`}
      </Button>,
    }] : [];
    if (earlier.has(id) && !expanded) return toggle;
    const state = checkpoint === last && kind !== "DELIVERED" ? "current" : "done";
    return [...toggle, kind === "GPS" && latitude !== null && longitude !== null
      ? { key: id, minor: true, quiet: earlier.has(id), state, detail: <LocalTime value={occurredAt} />,
        title: <span title={`${latitude.toFixed(4)}, ${longitude.toFixed(4)}`}>{checkpointLabels.GPS} near {nearestCity(latitude, longitude)}</span> }
      : { key: id, state, title: checkpointLabels[kind], detail: <LocalTime value={occurredAt} /> }];
  });
  const reached = new Set(checkpoints.map(({ kind }) => kind));
  const upcoming = stops.filter((kind) => !reached.has(kind)).map((kind): TimelineItem => ({ key: kind, state: "upcoming", title: checkpointLabels[kind] }));

  return <Timeline label="Checkpoints" items={[...items, ...upcoming]} />;
}
