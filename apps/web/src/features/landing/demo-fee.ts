export const freeMinutes = 120;
const centsPerHour = 5_000;

/** The rule the API bills by: two free hours, then $50 an hour by the second, rounded up to the cent. */
export function demoFeeCents(minutes: number) {
  return Math.ceil(Math.max(0, minutes - freeMinutes) * 60 * centsPerHour / 3_600);
}
