const detentionFreeMinutes = 120;
const detentionHourlyRateCents = 5000;
const maxBillableSeconds = 604800n;

export function isAmountCents(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value >= min && value <= max;
}

/** Waiting time counts from the arrival, or from `readyAt` if the carrier came before the load was ready. */
export function calculateDetentionCharge(arrivedAt: Date, departedAt: Date, readyAt = arrivedAt) {
  const [arrival, departure, ready] = [arrivedAt, departedAt, readyAt].map((time) => time.getTime());
  if (![arrival, departure, ready].every(Number.isSafeInteger) || departure < arrival) {
    throw new RangeError("Detention requires a valid, ordered arrival and departure.");
  }

  const elapsedSeconds = BigInt(Math.max(0, departure - Math.max(arrival, ready))) / 1000n;
  const chargeableSeconds = elapsedSeconds - BigInt(detentionFreeMinutes) * 60n;
  const billableSeconds = chargeableSeconds <= 0n ? 0n : chargeableSeconds > maxBillableSeconds ? maxBillableSeconds : chargeableSeconds;
  return {
    freeMinutes: detentionFreeMinutes,
    hourlyRateCents: detentionHourlyRateCents,
    billableSeconds: Number(billableSeconds),
    // Rounded up to the cent.
    amountCents: Number((billableSeconds * BigInt(detentionHourlyRateCents) + 3599n) / 3600n),
  };
}
