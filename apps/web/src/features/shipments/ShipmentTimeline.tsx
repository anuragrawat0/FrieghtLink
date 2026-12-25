"use client";

import { useState } from "react";
import { Button } from "../../components/ui/button";
import { nearestCity } from "../loads/cities";
import { LocalTime } from "../ui/presentation";
import { Timeline, type TimelineItem } from "../ui/timeline";
import { checkpointLabels, type Checkpoint } from "./types";

const recentPositions = 4;

export type PlaceName = (latitude: number, longitude: number) => string;

export function ShipmentTimeline({ checkpoints, placeName = nearestCity }: { checkpoints: Checkpoint[]; placeName?: PlaceName }) {
  const [expanded, setExpanded] = useState(false);
  const positions = checkpoints.filter(({ kind }) => kind === "GPS");
  // One older position is not worth hiding behind a button.
  const earlier = positions.length > recentPositions + 1 ? positions.slice(0, -recentPositions) : [];

  const items = checkpoints.flatMap((checkpoint, index): TimelineItem[] => {
    const { id, kind, occurredAt, latitude, longitude } = checkpoint;
    const latest = index === checkpoints.length - 1;
    const item: TimelineItem = {
      key: id, mark: !latest ? "past" : kind === "DELIVERED" ? "final" : "live", time: <LocalTime value={occurredAt} short />,
      title: kind === "GPS" && latitude !== null && longitude !== null
        ? <span title={`${latitude.toFixed(4)}, ${longitude.toFixed(4)}`}>{checkpointLabels.GPS} near {placeName(latitude, longitude)}</span>
        : checkpointLabels[kind],
    };
    const shown = expanded || !earlier.includes(checkpoint) ? [item] : [];
    // The list is turned around below, so this puts the button after the oldest position.
    return checkpoint !== earlier[0] ? shown : [{
      key: "earlier-positions",
      title: <Button variant="link" size="inline" className="text-sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Show recent positions only" : `Show ${earlier.length} earlier positions`}
      </Button>,
    }, ...shown];
  });

  return <Timeline label="Checkpoints" items={items.reverse()} />;
}
