import { CircleDollarSign, FileCheck2, History, Radio, Timer, Undo2 } from "lucide-react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { Brand } from "../ui/brand";
import { HoverGrid } from "./effects/hover-grid";
import { NumberTicker } from "./effects/number-ticker";
import { Hero } from "./Hero";
import { fafSummary, topLanes } from "./lane-map-data";
import { LandingNav } from "./LandingNav";
import { SplitHeading } from "./SplitHeading";
import { Story } from "./Story";

const features = [
  { title: "Carriers are checked by a person", text: "An admin reads the insurance certificate, MC number and safety rating before a carrier can bid.", Icon: FileCheck2 },
  { title: "Stale offers cannot be accepted", text: "Each counter is a new revision. If the offer moved while you were deciding, you are told and nothing is booked.", Icon: Undo2 },
  { title: "Checkpoints stay in order", text: "Arrival, pickup, position and delivery are recorded once, timestamped and never edited.", Icon: History },
  { title: "Detention is calculated", text: "Two hours are free at each stop. After that it is $50 an hour, prorated to the second.", Icon: Timer },
  { title: "One invoice per shipment", text: "Linehaul plus detention, paid through Stripe Checkout in sandbox mode. The carrier gets a statement for the full amount.", Icon: CircleDollarSign },
  { title: "Both sides stay current", text: "Offers, positions and payments appear as they happen. If the connection drops, the page catches up when it returns.", Icon: Radio },
];
const tons = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export function LandingPage() {
  return <>
    <div className="on-night"><LandingNav /></div>
    <main>
    <div className="on-night overflow-hidden"><Hero /></div>
    <Story />

    <section id="features" aria-labelledby="features-heading" className="wrap py-20 lg:py-28">
      <h2 id="features-heading" className="max-w-[24ch] text-xl font-semibold sm:text-2xl">The parts of the job that usually live in phone calls</h2>
      <HoverGrid className="-mx-5 mt-10 sm:grid-cols-2 lg:grid-cols-3" items={features.map(({ title, text, Icon }) => ({
        key: title,
        content: <div className="p-5 lg:pb-8">
          <Icon className="size-5 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
          <h3 className="mt-4 text-md font-semibold">{title}</h3>
          <p className="mt-1.5 text-ink-muted">{text}</p>
        </div>,
      }))} />
    </section>

    <section id="data" aria-labelledby="data-heading" className="border-y bg-surface">
      <div className="wrap grid gap-12 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-20 lg:py-28">
        <div>
          <SplitHeading id="data-heading" className="text-xl font-semibold sm:text-2xl">Your lane rates, next to the national market</SplitHeading>
          <p className="mt-4 max-w-[34rem] text-md text-ink-soft">
            Analytics sets FreightLink deliveries beside FAF6, the freight estimates published by the U.S. Department of Transportation.
            The bundled file covers {fafSummary.stateLanes.toLocaleString("en-US")} state-to-state truck lanes for 2022.
          </p>
          <dl className="mt-10 grid grid-cols-2 gap-6 border-t pt-6">
            <div className="flex flex-col-reverse justify-end gap-1">
              <dt className="text-sm text-ink-muted">short tons trucked between states in 2022</dt>
              <dd className="text-xl font-medium sm:text-2xl"><NumberTicker value={fafSummary.interstateTons / 1e9} decimals={2} />B</dd>
            </div>
            <div className="flex flex-col-reverse justify-end gap-1">
              <dt className="text-sm text-ink-muted">value of that freight, in 2022 dollars</dt>
              <dd className="text-xl font-medium sm:text-2xl">$<NumberTicker value={fafSummary.interstateValueUsd / 1e12} decimals={2} />T</dd>
            </div>
          </dl>
        </div>
        <div>
          <table className="w-full text-left tabular-nums">
            <caption className="pb-3 text-left font-medium">Heaviest interstate truck lanes, 2022</caption>
            <thead className="text-sm text-ink-muted"><tr className="border-b">
              <th scope="col" className="py-2 font-normal">Lane</th><th scope="col" className="hidden py-2 font-normal sm:table-cell">Top commodity</th>
              <th scope="col" className="w-[38%] py-2 text-right font-normal">Million short tons</th>
            </tr></thead>
            <tbody>{topLanes.map(({ from, to, tons: weight, commodity }) => <tr key={from + to} className="border-b">
              <th scope="row" className="py-3 font-medium">{from}<span className="px-1.5 text-ink-muted" aria-hidden="true">→</span><span className="sr-only"> to </span>{to}</th>
              <td className="hidden py-3 text-ink-muted sm:table-cell">{commodity}</td>
              <td className="py-3"><span className="flex items-center justify-end gap-3">
                <span aria-hidden="true" className="h-1 flex-1"><span className="block h-full bg-cobalt" style={{ width: `${100 * weight / topLanes[0].tons}%` }} /></span>
                <span className="w-9 text-right">{tons.format(weight / 1e6)}</span>
              </span></td>
            </tr>)}</tbody>
          </table>
          <p className="mt-4 text-sm text-ink-muted">
            Source: <a className="text-cobalt underline-offset-4 hover:underline" href="https://www.bts.gov/faf">U.S. DOT BTS, Freight Analysis Framework 6</a>. Truck leg only.
          </p>
        </div>
      </div>
    </section>

    <section aria-labelledby="start-heading" className="on-night">
      <div className="wrap grid gap-8 py-24 lg:grid-cols-[1fr_auto] lg:items-end lg:py-36">
        <SplitHeading id="start-heading" className="text-display max-w-[12ch] font-semibold">Run a load through it.</SplitHeading>
        <div className="max-w-sm">
          <p className="text-md text-night-muted">Open one window as a shipper and another as a carrier, then watch the same job from both sides.</p>
          <Button asChild variant="night" size="lg" className="mt-6"><Link href="/register">Create an account</Link></Button>
        </div>
      </div>
    </section>
    </main>
    <footer className="on-night border-t border-night-line">
        <div className="wrap flex flex-wrap items-center gap-x-8 gap-y-4 py-8 text-sm text-night-muted">
          <Brand className="text-night-text" />
          <p>Demo project. Stripe sandbox payments, simulated GPS, no real freight.</p>
          <nav aria-label="Account" className="flex gap-6 md:ml-auto">
            <Link href="/login" className="rounded-sm hover:text-night-text">Sign in</Link>
            <Link href="/register" className="rounded-sm hover:text-night-text">Register</Link>
          </nav>
        </div>
    </footer>
  </>;
}
