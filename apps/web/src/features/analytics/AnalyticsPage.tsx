"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import { Table } from "../ui/presentation";
import styles from "./analytics.module.css";

type Source = "live" | "sample";
type DateRange = { from: string; to: string };
type Lane = {
  pickupCity: string; pickupRegion: string; deliveryCity: string; deliveryRegion: string; shipmentCount: number;
};
type LaneRate = Lane & { averageRateCents: number };
type TransitTime = Lane & { averageTransitSeconds: number };
type MarketContext = Lane & { fafTruckTons: number | null; topCommodity: string | null };
type Scorecard = {
  carrierProfileId: string; carrierDisplayName: string; deliveredCount: number; averageTransitSeconds: number;
  onTimePercent: number;
};
type Report<T> = { shipmentCount: number; rows: T[] };
type Reports = {
  laneRates: Report<LaneRate>; transitTimes: Report<TransitTime>; scorecards: Report<Scorecard>;
  marketContext: Report<MarketContext>;
};
type Result = { query: string } & ({ reports: Reports } | { error: string });
const dayMs = 86_400_000;
const refreshMs = 30_000;
const tonnage = new Intl.NumberFormat("en-US");

function initialRange(): DateRange {
  const now = Date.now();
  return { from: new Date(now - 89 * dayMs).toISOString().slice(0, 10), to: new Date(now).toISOString().slice(0, 10) };
}

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function laneCells(lane: Lane) {
  return <>
    <td><span className={styles.city}>{lane.pickupCity}</span>, {lane.pickupRegion}</td>
    <td><span className={styles.city}>{lane.deliveryCity}</span>, {lane.deliveryRegion}</td>
    <td>{lane.shipmentCount}</td>
  </>;
}

function laneKey({ pickupCity, pickupRegion, deliveryCity, deliveryRegion }: Lane) {
  return JSON.stringify([pickupCity, pickupRegion, deliveryCity, deliveryRegion]);
}

function AnalyticsTables({ laneRates, transitTimes, scorecards, marketContext }: Reports) {
  const maxRate = laneRates.rows.reduce((max, row) => Math.max(max, row.averageRateCents), 1);
  const contextByLane = new Map(marketContext.rows.map((row) => [laneKey(row), row]));
  return <>
    <section aria-labelledby="lane-rates-heading">
      <h2 id="lane-rates-heading">Lane rates</h2>
      <Table label="Lane rates" headers={["Pickup", "Delivery", "Shipments", "Average rate", "FAF truck tons (2022)", "Top commodity"]}>
        {laneRates.rows.map((row) => {
          const key = laneKey(row);
          const context = contextByLane.get(key);
          return <tr key={key}>
            {laneCells(row)}
            <td className="number">
              {formatRate(row.averageRateCents)}
              <div className={styles.barTrack} aria-hidden="true">
                <div className={styles.bar} style={{ width: `${100 * row.averageRateCents / maxRate}%` }} />
              </div>
            </td>
            <td className="number">{context?.fafTruckTons == null ? "—" : tonnage.format(context.fafTruckTons)}</td>
            <td>{context?.topCommodity ?? "—"}</td>
          </tr>;
        })}
      </Table>
      <p className="muted">Source: U.S. DOT BTS, Freight Analysis Framework v6 (2022)</p>
    </section>
    <section aria-labelledby="transit-times-heading">
      <h2 id="transit-times-heading">Transit times</h2>
      <Table label="Transit times" headers={["Pickup", "Delivery", "Shipments", "Average transit"]}>
        {transitTimes.rows.map((row) => <tr key={laneKey(row)}>
          {laneCells(row)}<td>{duration(row.averageTransitSeconds)}</td>
        </tr>)}
      </Table>
    </section>
    <section aria-labelledby="carrier-scorecards-heading">
      <h2 id="carrier-scorecards-heading">Carrier scorecards</h2>
      <Table label="Carrier scorecards" headers={["Carrier", "Delivered", "On-time %", "Average transit"]}>
        {scorecards.rows.map((row) => <tr key={row.carrierProfileId}>
          <th scope="row">{row.carrierDisplayName}</th><td>{row.deliveredCount}</td>
          <td>{row.onTimePercent.toFixed(1)}%</td><td>{duration(row.averageTransitSeconds)}</td>
        </tr>)}
      </Table>
    </section>
  </>;
}

export function AnalyticsPage() {
  const [draft, setDraft] = useState(initialRange);
  const [{ range, source }, setFilters] = useState<{ range: DateRange; source: Source }>({ range: draft, source: "live" });
  const [result, setResult] = useState<Result>();
  const { run, cancel } = useRequestScope();
  const endExclusive = new Date(`${range.to}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const query = new URLSearchParams({
    from: `${range.from}T00:00:00.000Z`,
    to: endExclusive.toISOString(),
    source,
  }).toString();

  useEffect(() => {
    let pending = false;

    function refresh() {
      if (pending) return;
      pending = true;
      run(async (signal) => {
        const [laneRates, transitTimes, scorecards, marketContext] = await Promise.all([
          apiFetch<Report<LaneRate>>(`/analytics/lane-rates?${query}`, { signal }),
          apiFetch<Report<TransitTime>>(`/analytics/transit-times?${query}`, { signal }),
          apiFetch<Report<Scorecard>>(`/analytics/carrier-scorecards?${query}`, { signal }),
          apiFetch<Report<MarketContext>>(`/analytics/market-context?${query}`, { signal }),
        ]);
        return { laneRates: laneRates.data, transitTimes: transitTimes.data, scorecards: scorecards.data, marketContext: marketContext.data };
      }, {
        onSuccess: (reports) => setResult({ query, reports }),
        onError: (error) => setResult({ query, error: error instanceof Error ? error.message : "Could not load analytics." }),
        onSettled: () => { pending = false; },
      });
    }

    refresh();
    const timer = window.setInterval(refresh, refreshMs);
    return () => {
      window.clearInterval(timer);
      cancel();
    };
  }, [query, run, cancel]);

  function changeSource(nextSource: Source) {
    setFilters({ source: nextSource, range: draft.from && draft.to ? draft : range });
  }

  const current = result?.query === query ? result : undefined;
  const datesPending = draft.from !== range.from || draft.to !== range.to;
  return <div className={styles.analytics}>
    <h1>Analytics</h1>
    <form className="card" onSubmit={(event) => { event.preventDefault(); setFilters({ range: draft, source }); }}>
      <fieldset className={styles.filters}>
        <legend>Delivery dates (UTC)</legend>
        <label>From <input type="date" required value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>To <input type="date" required value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
        <button type="submit">Apply dates</button>
      </fieldset>
      {datesPending && <p className="muted">Date edits are pending. Choose Apply dates to refresh the results.</p>}
      <fieldset className={styles.filters}>
        <legend>Source</legend>
        <label><input type="radio" name="source" checked={source === "live"} onChange={() => changeSource("live")} /> Live</label>
        <label><input type="radio" name="source" checked={source === "sample"} onChange={() => changeSource("sample")} /> Sample</label>
      </fieldset>
    </form>
    {source === "sample" && <p className={styles.banner}>Sample data</p>}
    {!current ? <p role="status">Loading analytics…</p> : "error" in current ? <p role="alert">{current.error}</p> : <>
      <p className="card">Delivered shipments <strong>{current.reports.laneRates.shipmentCount}</strong></p>
      {current.reports.laneRates.shipmentCount === 0
        ? <p className="empty">No delivered shipments match this date range and source.</p>
        : <AnalyticsTables {...current.reports} />}
    </>}
  </div>;
}
