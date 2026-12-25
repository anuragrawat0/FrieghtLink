export type Point = readonly [latitude: number, longitude: number];

const speedKmh = 65;

/** Straight-line kilometres, with the same earth radius the API uses for the ETA. */
export function distanceKm([fromLat, fromLng]: Point, [toLat, toLng]: Point) {
  const radians = Math.PI / 180;
  const a = Math.sin((toLat - fromLat) * radians / 2) ** 2 +
    Math.cos(fromLat * radians) * Math.cos(toLat * radians) * Math.sin((toLng - fromLng) * radians / 2) ** 2;
  return 2 * 6_371 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function formatKm(km: number) {
  return `${Math.round(km).toLocaleString("en-US")} km`;
}

/** The ETA rule applied to a whole lane, rounded up to the minute. */
export function formatDrive(km: number) {
  const minutes = Math.ceil(km / speedKmh * 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min at ${speedKmh} km/h`;
}
