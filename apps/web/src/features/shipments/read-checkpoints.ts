import { apiFetch } from "../../lib/api";
import type { Checkpoint } from "./types";

const pageSize = 100;

/** Every checkpoint, oldest first. */
export async function readCheckpoints(shipmentId: string, signal: AbortSignal) {
  const checkpoints: Checkpoint[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, meta } = await apiFetch<Checkpoint[]>(`/shipments/${shipmentId}/checkpoints?limit=${pageSize}&offset=${offset}`, { signal });
    checkpoints.push(...data);
    if (!meta?.hasMore) return checkpoints;
  }
}

/** The recorded positions, ready for the map. */
export function trailOf(checkpoints: Checkpoint[]) {
  return checkpoints.flatMap(({ latitude, longitude }): [number, number][] => latitude === null || longitude === null ? [] : [[latitude, longitude]]);
}
