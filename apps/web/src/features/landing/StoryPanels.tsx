import { Button } from "../../components/ui/button";
import { StatusBadge } from "../ui/presentation";
import region from "./images/region.svg";

// Illustrations of the app at each step. The amounts follow one sample load from offer to payout.

function Stop({ city, time }: { city: string; time: string }) {
  return <div><p className="font-medium">{city}</p><p className="text-sm text-ink-muted">{time}</p></div>;
}

function Post() {
  return <div className="w-full max-w-115 rounded-xl bg-surface p-6 shadow-overlay">
    <p className="text-[1.125rem] font-semibold tracking-[-0.02em]">Palletized paper goods, 18 pallets</p>
    <div className="mt-5 flex gap-4">
      <svg viewBox="0 0 14 92" className="h-23 w-3.5" fill="none" aria-hidden="true">
        <path d="M7 12v68" className="stroke-cobalt" strokeWidth="2" /><circle cx="7" cy="10" r="5" className="fill-cobalt" />
        <circle cx="7" cy="82" r="4.5" className="fill-surface stroke-cobalt" strokeWidth="3" />
      </svg>
      <div className="flex flex-col justify-between"><Stop city="Chicago, IL" time="Ready Dec 23, 8:00 AM" /><Stop city="Columbus, OH" time="Deliver by Dec 23, 6:00 PM" /></div>
    </div>
    <Button size="sm" className="mt-6 w-full">Create and publish</Button>
  </div>;
}

function Offer({ from, amount, tone }: { from: string; amount: string; tone: "them" | "you" | "agreed" }) {
  return <div className={{
    them: "w-[74%] rounded-xl bg-surface px-4.5 py-3.5 shadow-hover",
    you: "w-[74%] self-end rounded-xl bg-ink px-4.5 py-3.5 text-surface",
    agreed: "w-[74%] rounded-xl bg-surface px-4.5 py-3.5 shadow-hover ring-2 ring-cobalt",
  }[tone]}>
    <p className={{ them: "text-xs text-ink-muted", you: "text-xs text-night-muted", agreed: "text-xs text-cobalt-deep" }[tone]}>{from}</p>
    <p className="text-lg font-semibold tabular-nums">{amount}</p>
  </div>;
}

function Bid() {
  return <div className="flex w-full max-w-115 flex-col gap-3">
    <Offer tone="them" from="North Ridge Freight" amount="$1,200.00" />
    <Offer tone="you" from="Your counteroffer" amount="$1,100.00" />
    <Offer tone="agreed" from="Carrier agreed" amount="$1,100.00" />
    <Button size="sm" className="mt-2">Carrier agreed — Accept</Button>
  </div>;
}

function Track() {
  return <div className="w-full max-w-130 overflow-hidden rounded-xl bg-surface shadow-overlay">
    <div className="relative aspect-[1000/560] overflow-hidden">
      <img src={region.src} alt="" loading="lazy" className="absolute -top-[12%] left-0 w-full max-w-none" />
      <svg viewBox="0 88 1000 560" className="absolute inset-0 size-full" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M611 450L847 570" className="stroke-route-ahead" strokeWidth="5" strokeDasharray="3 13" />
        <path d="M153 190L289 238 399 340 529 371 611 450" className="stroke-cobalt" strokeWidth="7" />
        <circle cx="153" cy="190" r="12" className="fill-cobalt stroke-surface" strokeWidth="5" />
        <circle cx="847" cy="570" r="11" className="fill-surface stroke-ink" strokeWidth="6" />
        <circle cx="611" cy="450" r="34" className="fill-cobalt/16" /><circle cx="611" cy="450" r="16" className="fill-cobalt stroke-surface" strokeWidth="6" />
      </svg>
    </div>
    <div className="flex items-center justify-between gap-2 px-4 py-4.5 sm:px-5.5">
      <div><p className="text-xs text-ink-muted">Estimated arrival</p><p className="text-lg font-semibold tabular-nums">3:23 PM</p></div>
      <p className="rounded-full bg-good-soft px-3 py-1.25 text-xs font-medium whitespace-nowrap text-good sm:text-sm">Before the deadline</p>
    </div>
  </div>;
}

function Settle() {
  return <div className="w-full max-w-110 rounded-xl bg-surface p-6.5 tabular-nums shadow-overlay">
    <div className="flex items-center justify-between"><p className="text-[1.125rem] font-semibold tracking-[-0.02em]">Invoice</p><StatusBadge status="PAID" /></div>
    <dl className="mt-5.5 grid gap-3">
      {[["Linehaul", "$1,100.00"], ["Pickup detention, 26 min", "$0.00"], ["Delivery detention, 2 h 30 min", "$25.00"]].map(([label, amount]) =>
        <div key={label} className="flex justify-between gap-4"><dt className="text-ink-muted">{label}</dt><dd>{amount}</dd></div>)}
      <div className="mt-2 flex items-baseline justify-between border-t pt-5"><dt className="font-medium">Total</dt><dd className="text-xl font-semibold">$1,125.00</dd></div>
    </dl>
    <p className="mt-4 text-sm text-ink-muted">Payout statement created for the carrier: $1,125.00</p>
  </div>;
}

export const storySteps = [
  { name: "Post", text: "Pick two cities and a window. The load goes live to approved carriers.", Panel: Post },
  { name: "Bid", text: "Trade offers until one number works for both sides.", Panel: Bid },
  { name: "Track", text: "Follow checkpoints, position and a fresh ETA on one map.", Panel: Track },
  { name: "Settle", text: "Proof of delivery issues the invoice. Payment closes it.", Panel: Settle },
];
