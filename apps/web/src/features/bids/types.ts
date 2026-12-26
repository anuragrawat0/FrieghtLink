export type BidStatus = "ACTIVE" | "ACCEPTED" | "CLOSED";
export type BidRole = "shipper" | "carrier";

export type Offer = {
  revision: number;
  authorUserId: string;
  authorRole: "SHIPPER" | "CARRIER";
  amountCents: number;
  createdAt: string;
};

export type Bid = {
  id: string;
  loadId: string;
  carrierProfileId: string;
  carrierDisplayName: string;
  status: BidStatus;
  currentRevision: number;
  currentOffer: Offer;
  createdAt: string;
  updatedAt: string;
};

export type BidDetail = Bid & { offers: Offer[] };

export function formatRate(amountCents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amountCents / 100);
}

export const offerLimits = { min: 50, max: 90_000_000 };

/** Reads "1,050" or "1050.50" as cents. Anything else, or outside the allowed range, is undefined. */
export function parseAmount(text: string) {
  const digits = text.trim().replace(/^\$/, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(digits)) return undefined;
  const cents = Math.round(Number(digits.replaceAll(",", "")) * 100);
  return cents >= offerLimits.min && cents <= offerLimits.max ? cents : undefined;
}

/** Agreeing takes at least three offers: a bid, a counteroffer and the carrier's answer. Only the full bid can tell. */
export function mayBeAgreed({ status, currentRevision, currentOffer }: Bid) {
  return status === "ACTIVE" && currentRevision >= 3 && currentOffer.authorRole === "CARRIER";
}

/** The carrier has answered the shipper's price with the same price. The shipper still has to confirm. */
export function isAgreed({ status, offers }: BidDetail) {
  const [previous, last] = offers.slice(-2);
  return status === "ACTIVE" && last?.authorRole === "CARRIER" && previous.authorRole === "SHIPPER" && last.amountCents === previous.amountCents;
}
