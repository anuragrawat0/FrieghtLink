"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { useRequestScope } from "../../lib/use-request-scope";
import { cn } from "../../lib/utils";
import { DateRangeField, type DayRange } from "../ui/date-range-field";
import { ListTable, type Column } from "../ui/list-table";
import { EmptyState, errorMessage, PageHeader } from "../ui/page";
import { Notice } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { LaneTile } from "./LaneTile";
import { formatCount, formatDollars, formatDuration, readReport, type LaneRow, type Report, type Source } from "./report";

const dayMs = 86_400_000;
const refreshMs = 30_000;
const maxDays = 366;
const sources = [["live", "Live"], ["sample", "Sample"]] as const;
const listed = 4;
const bars = 6;
/** More shipments than this and one mark each is no longer countable. */
const maxTicks = 60;

function lastNinetyDays(): DayRange {
  const now = Date.now();
  return { from: new Date(now - 89 * dayMs).toISOString().slice(0, 10), to: new Date(now).toISOString().slice(0, 10) };
}

function queryFor({ from, to }: DayRange, source: Source) {
  return new URLSearchParams({ from: `${from}T00:00:00.000Z`, to: new Date(Date.parse(`${to}T00:00:00.000Z`) + dayMs).toISOString(), source }).toString();
}

const laneName = (lane: LaneRow) => `${lane.from}, ${lane.fromRegion} to ${lane.to}, ${lane.toRegion}`;
const figure = "text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.045em] tabular-nums";

function Tile({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return <section className={cn("panel flex min-w-0 flex-col px-6 py-5.5", className)}><h2 className="text-sm font-medium text-ink-muted">{title}</h2>{children}</section>;
}

function OnTime({ report: { onTime, carriers } }: { report: Report }) {
  const total = carriers.reduce((sum, { deliveredCount }) => sum + deliveredCount, 0);
  const share = total ? onTime / total : 0;
  return <section className="flex min-w-0 flex-col rounded-xl bg-cobalt px-6 py-5.5 text-surface">
    <h2 className="text-sm font-medium">Arrived on time</h2>
    <p className={cn(figure, "mt-1")}>{(share * 100).toFixed(1)}%</p>
    <div aria-hidden="true" className="mt-auto pt-4.5">
      {total <= maxTicks ? <div className="flex h-6.5 gap-0.5">{Array.from({ length: total }, (_, index) => <span key={index} className={cn("flex-1 rounded-[2px]", index < onTime ? "bg-surface" : "bg-surface/30")} />)}</div>
        : <div className="h-6.5 rounded-[4px] bg-surface/30"><div className="h-full rounded-[4px] bg-surface" style={{ width: `${share * 100}%` }} /></div>}
    </div>
    <p className="mt-2 text-xs">{formatCount(onTime)} of {formatCount(total)} shipments</p>
  </section>;
}

/** Every lane's rate on one line, with the average marked. */
function AverageRate({ report: { lanes, averageRateCents } }: { report: Report }) {
  const rates = lanes.map(({ rateCents }) => rateCents);
  const [low, high] = [Math.min(...rates), Math.max(...rates)];
  const at = (rate: number) => `${high === low ? 50 : (rate - low) / (high - low) * 100}%`;
  return <Tile title="Average rate">
    <p className={cn(figure, "mt-1")}>{formatDollars(averageRateCents)}</p>
    <div className="relative mx-1.25 mt-auto h-6.5 max-xl:mt-4.5">
      <span aria-hidden="true" className="absolute -inset-x-1.25 top-3 h-0.5 bg-rail" />
      {lanes.map((lane) => <span key={lane.id} title={`${laneName(lane)}, ${formatDollars(lane.rateCents)}`} className="absolute top-2 size-2.5 -translate-x-1/2 rounded-full bg-marker ring-2 ring-surface" style={{ left: at(lane.rateCents) }} />)}
      <span aria-hidden="true" className="absolute top-0 h-6.5 w-1 -translate-x-1/2 rounded-full bg-cobalt" style={{ left: at(averageRateCents) }} />
    </div>
    <p className="mt-1.5 flex justify-between text-xs text-ink-muted tabular-nums">{high === low ? <span>The same on every lane</span> : <><span>{formatDollars(low)}</span><span>{formatDollars(high)}</span></>}</p>
  </Tile>;
}

function TransitByLane({ report: { lanes, averageTransitSeconds }, className }: { report: Report; className?: string }) {
  const rows = lanes.slice(0, bars).sort((a, b) => a.transitSeconds - b.transitSeconds);
  const longest = rows.at(-1)?.transitSeconds || 1;
  return <Tile title={lanes.length > bars ? `Average transit on the ${bars} busiest lanes` : "Average transit by lane"} className={className}>
    <p className="mt-1 mb-4 flex flex-wrap items-baseline gap-x-3"><span className={cn(figure, "text-[2rem]")}>{formatDuration(averageTransitSeconds)}</span><span className="text-xs text-ink-muted">across all shipments</span></p>
    <ul className="mt-auto grid gap-2.75 text-sm">{rows.map((lane, index) => <li key={lane.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 sm:grid-cols-[10.25rem_minmax(0,1fr)_auto]">
      <span className="truncate" title={laneName(lane)}>{lane.from} to {lane.to}</span>
      <span aria-hidden="true" className="h-2 rounded-[3px] bg-sunken max-sm:col-span-2 max-sm:row-start-2"><span className={cn("block h-2 rounded-[3px]", index ? "bg-today" : "bg-cobalt")} style={{ width: `${lane.transitSeconds / longest * 100}%` }} /></span>
      <span className="min-w-19.5 text-right tabular-nums">{formatDuration(lane.transitSeconds)}</span>
    </li>)}</ul>
  </Tile>;
}

const row = "flex items-center gap-3.5 border-t border-line-soft py-3.25";
const rowFigure = "text-[1.25rem] font-semibold tracking-[-0.03em] tabular-nums";

function Carriers({ carriers, className }: { carriers: Report["carriers"]; className?: string }) {
  const rest = carriers.length - listed;
  return <Tile title="Carriers by shipments delivered" className={className}>
    <ul className="mt-3.5">{carriers.slice(0, listed).map((carrier) => <li key={carrier.carrierProfileId} className={row}>
      <span aria-hidden="true" className="grid size-8.5 shrink-0 place-items-center rounded-[10px] bg-cobalt-soft text-xs font-semibold text-cobalt-deep">{carrier.carrierDisplayName.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}</span>
      <span className="min-w-0 flex-1"><span className="block font-medium [overflow-wrap:anywhere]">{carrier.carrierDisplayName}</span><span className="block text-xs text-ink-muted">{carrier.onTimeCount} of {carrier.deliveredCount} on time, {formatDuration(carrier.averageTransitSeconds)} on average</span></span>
      <span className={rowFigure}>{carrier.onTimePercent.toFixed(1)}%</span>
    </li>)}</ul>
    {rest > 0 && <p className="mt-auto border-t border-line-soft pt-3 text-xs text-ink-muted">{rest} more {rest === 1 ? "carrier" : "carriers"} delivered fewer shipments</p>}
  </Tile>;
}

function HighestRates({ lanes, className }: { lanes: LaneRow[]; className?: string }) {
  return <Tile title="Highest-rate lanes" className={className}>
    <ul className="mt-3.5">{[...lanes].sort((a, b) => b.rateCents - a.rateCents).slice(0, listed).map((lane) => <li key={lane.id} className={row}>
      <span className="min-w-0 flex-1"><span className="block font-medium">{laneName(lane)}</span>
        <span className="block text-xs text-ink-muted">{lane.tons === null ? "No federal truck volume for this state pair" : `${formatCount(lane.tons)} truck tons by state pair${lane.commodity ? `, ${lane.commodity.toLowerCase()}` : ""}`}</span></span>
      <span className={rowFigure}>{formatDollars(lane.rateCents)}</span>
    </li>)}</ul>
  </Tile>;
}

const columns: Column<LaneRow>[] = [
  { header: "Lane", className: "w-[27%]", cell: (lane) => <span className="font-medium">{laneName(lane)}</span> },
  { header: "Shipments", className: "w-[11%]", align: "right", cell: (lane) => formatCount(lane.shipments) },
  { header: "Average rate", className: "w-[13%]", align: "right", cell: (lane) => formatDollars(lane.rateCents) },
  { header: "Average transit", className: "w-[15%]", align: "right", cell: (lane) => formatDuration(lane.transitSeconds) },
  { header: "Truck tons, 2022", className: "w-[15%]", align: "right", cell: (lane) => lane.tons === null ? "No record" : formatCount(lane.tons) },
  { header: "Top commodity", className: "w-[19%]", cell: (lane) => lane.commodity ?? "No record" },
];

function ReportView({ report }: { report: Report }) {
  const wide = "sm:col-span-2";
  return <>
    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <LaneTile lanes={report.lanes} shipments={report.shipments} className={cn(wide, "xl:row-span-2")} />
      <OnTime report={report} />
      <AverageRate report={report} />
      <TransitByLane report={report} className={wide} />
      <Carriers carriers={report.carriers} className={wide} />
      <HighestRates lanes={report.lanes} className={wide} />
    </div>
    <section className="panel mt-4 overflow-hidden">
      <h2 className="px-6 pt-5 pb-2 text-md font-semibold">All lanes</h2>
      <ListTable label="All lanes" columns={columns} rows={report.lanes} />
      <p className="border-t border-line-soft px-6 pt-3.5 pb-5 text-xs text-ink-muted">Truck tons and top commodity: U.S. DOT BTS, Freight Analysis Framework v6. They describe the state pair, not the city lane.</p>
    </section>
  </>;
}

function ReportSkeleton() {
  return <div role="status" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <span className="sr-only">Loading analytics…</span>
    <Skeleton className="h-105 rounded-xl sm:col-span-2 xl:row-span-2" /><Skeleton className="h-43 rounded-xl" /><Skeleton className="h-43 rounded-xl" /><Skeleton className="h-58 rounded-xl sm:col-span-2" />
  </div>;
}

export function AnalyticsPage() {
  const [range, setRange] = useState(lastNinetyDays);
  const [source, setSource] = useState<Source>("live");
  const [result, setResult] = useState<{ query: string; report: Report }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { run, cancel } = useRequestScope();
  const query = queryFor(range, source);

  useEffect(() => {
    let pending = false;
    function refresh() {
      if (pending) return;
      pending = true;
      run((signal) => readReport(query, signal), {
        onSuccess: (report) => { setResult({ query, report }); setError(""); },
        onError: (failure) => setError(errorMessage(failure, "Could not load analytics.")),
        onSettled: () => { pending = false; },
      });
    }
    setError("");
    refresh();
    const timer = window.setInterval(refresh, refreshMs);
    return () => { window.clearInterval(timer); cancel(); };
  }, [query, attempt, run, cancel]);

  // Refreshes update the same elements in place, so the lanes only draw in for a new range or source.
  const report = result?.query === query ? result.report : undefined;
  return <>
    <PageHeader title="Analytics" description={<span className="text-sm">{source === "sample" ? "Sample data. Seeded demo shipments, not live activity." : "Delivered shipments. Updates every 30 seconds."}</span>}>
      <Segmented label="Source" options={sources} value={source} onChange={setSource} />
      <DateRangeField label="Delivery dates" value={range} onChange={setRange} maxDays={maxDays} hint="Delivery dates in UTC, up to 366 days." />
    </PageHeader>
    {error && <Notice className="mt-5">{error}{report && " These figures are from the last successful update."}</Notice>}
    {!report ? error ? <Button variant="outline" className="mt-4" onClick={() => setAttempt(attempt + 1)}>Try again</Button> : <ReportSkeleton />
      : report.lanes.length ? <ReportView key={query} report={report} />
      : <div className="panel mt-6"><EmptyState title="No delivered shipments in this range" className="py-16">{source === "live" ? "Choose other dates, or switch to Sample to see the seeded demo shipments." : "Choose other dates to see the seeded demo shipments."}</EmptyState></div>}
  </>;
}
