import data from "./data/faf-truck-lanes.json" with { type: "json" };

export const fafTruckLanes = data.lanes;

const statePairs = new Map(fafTruckLanes.map((lane) => [`${lane.o}-${lane.d}`, lane]));

export function readFafTruckLane(pickupRegion: string, deliveryRegion: string) {
  return statePairs.get(`${pickupRegion}-${deliveryRegion}`);
}
