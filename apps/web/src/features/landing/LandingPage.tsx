import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Hero } from "./Hero";
import { LiveDemo } from "./LiveDemo";
import { PaidOut, SharedUpdate } from "./RuleDemos";
import { Story } from "./Story";
import { Tonnage } from "./Tonnage";

const checks = [["Insurance certificate", "Name and expiry"], ["Motor carrier number", "Format"], ["Safety rating", "Rating on file"]];

function Rule({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-20 gap-y-8 border-t border-line-strong py-10 lg:py-16">
    <div className="min-w-0 flex-[1_1_21.25rem]">
      <h3 className="text-row font-semibold text-balance">{title}</h3>
      <p className="mt-3.5 max-w-105 text-md tracking-normal text-ink-muted">{text}</p>
    </div>
    <div className="min-w-0 flex-[1.35_1_27.5rem]">{children}</div>
  </div>;
}

export function LandingPage() {
  return <>
    <main className="overflow-x-clip bg-surface">
      <Hero />
      <LiveDemo />
      <Story />

      <section id="rules" aria-labelledby="rules-heading" className="bg-canvas pt-[clamp(4rem,9vw,7.5rem)] pb-[clamp(1.5rem,4vw,3.5rem)]">
        <div className="wrap">
          <h2 id="rules-heading" className="text-claim mb-14 max-w-190 font-semibold text-balance">The awkward parts of freight, handled</h2>
          <Rule title="Detention, billed to the second" text="Two hours free at every stop, then $50 an hour. The clock starts when the freight is ready, not when a truck shows up early.">
            <p className="mb-3.5 flex items-baseline justify-between gap-4">
              <span className="text-md font-medium">150 minutes at the dock</span><span className="text-[2rem] leading-normal font-semibold tracking-[-0.035em] tabular-nums">$25.00</span>
            </p>
            <div className="flex h-18 gap-1 text-[1rem]">
              <p className="flex w-4/5 items-center rounded-[10px] bg-rail pl-5 text-ink-soft">120 min free</p>
              <p className="flex w-1/5 items-center justify-center rounded-[10px] bg-cobalt text-center text-surface">30 min</p>
            </div>
          </Rule>
          <Rule title="Every carrier is reviewed" text="An admin checks the documents before a carrier can see a single load.">
            <ul>
              {checks.map(([name, detail]) => <li key={name} className="flex items-center gap-4 border-b border-line-strong py-4 text-[1.25rem] font-medium tracking-[-0.015em]">
                <svg viewBox="0 0 20 20" className="size-5.5 shrink-0" fill="none" aria-hidden="true">
                  <circle cx="10" cy="10" r="10" className="fill-cobalt" /><path d="M6 10.3l2.7 2.7L14 7.5" className="stroke-surface" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {name}<span className="ml-auto text-right text-base font-normal tracking-normal text-ink-muted">{detail}</span>
              </li>)}
            </ul>
          </Rule>
          <Rule title="Nobody presses refresh" text="Bids, checkpoints and payments appear on both screens the moment they are saved."><SharedUpdate /></Rule>
          <Rule title="Paid means paid out" text="A verified payment closes the invoice and writes the carrier’s statement in one transaction. Both happen or neither does."><PaidOut /></Rule>
        </div>
      </section>

      <section id="data" aria-labelledby="data-heading" className="py-[clamp(4rem,9vw,7.5rem)]">
        <div className="wrap flex flex-wrap items-center gap-x-20 gap-y-12">
          <div className="min-w-0 flex-[1_1_21.25rem]">
            <h2 id="data-heading" className="text-section font-semibold text-balance">Lane rates with real market context</h2>
            <p className="mt-5 max-w-105 text-md tracking-normal text-ink-muted">Analytics sets every lane beside federal truck-freight volumes, so a rate never stands alone.</p>
            <p className="mt-5 text-sm text-ink-muted">Source: <a href="https://www.bts.gov/faf" className="text-cobalt-deep underline underline-offset-4 hover:text-cobalt">U.S. DOT BTS, Freight Analysis Framework v6</a>, 2022 truck tons by state pair.</p>
          </div>
          <Tonnage />
        </div>
      </section>
    </main>

    <div className="on-night">
      <section aria-labelledby="start-heading" className="wrap flex flex-wrap items-end justify-between gap-8 pt-[clamp(4.5rem,10vw,9rem)]">
        <h2 id="start-heading" className="text-close max-w-175 font-semibold text-balance">Your next load starts here</h2>
        <Button asChild variant="night" size="lg"><Link href="/register">Create an account</Link></Button>
      </section>
      <footer className="wrap pt-[clamp(4rem,8vw,7rem)] pb-10 text-sm text-night-soft">
        <div className="flex flex-wrap justify-between gap-x-12 gap-y-4 border-t border-night-line pt-7">
          <p className="max-w-155">FreightLink is a demo project. Payments run in the Stripe sandbox, GPS is simulated and payouts are records, not transfers. Figures shown in product previews are examples.</p>
          <nav aria-label="Footer" className="flex gap-6 text-night-text">
            <Link href="/login" className="rounded-sm hover:text-night-muted">Sign in</Link>
            <a href="https://github.com/anuragrawat0/FrieghtLink" className="rounded-sm hover:text-night-muted">Source code</a>
          </nav>
        </div>
      </footer>
    </div>
  </>;
}
