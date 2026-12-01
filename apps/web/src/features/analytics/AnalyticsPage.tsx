"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import styles from "./analytics.module.css";

type Source = "live" | "sample";
type DateRange = { from: string; to: string };
type Lane = {
  pickupCity: string; pickupRegion: string; deliveryCity: string; deliveryRegion: string; shipmentCount: number;
};
type LaneRate = Lane & { averageRateCents: number };
type TransitTime = Lane & { averageTransitSeconds: number };
type Scorecard = {
  carrierProfileId: string; carrierDisplayName: string; deliveredCount: number; averageTransitSeconds: number;
  onTimePercent: number;
};
type Report<T> = { shipmentCount: number; rows: T[] };
type Reports = { laneRates: Report<LaneRate>; transitTimes: Report<TransitTime>; scorecards: Report<Scorecard> };
type Result = { query: string } & ({ reports: Reports } | { error: string });
const dayMs = 86_400_000;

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

function AnalyticsTables({ laneRates, transitTimes, scorecards }: Reports) {
  const maxRate = laneRates.rows.reduce((max, row) => Math.max(max, row.averageRateCents), 1);
  return <>
    <section className={styles.tableSection} aria-labelledby="lane-rates-heading">
      <h2 id="lane-rates-heading">Lane rates</h2>
      <table aria-labelledby="lane-rates-heading">
        <thead><tr><th scope="col">Pickup</th><th scope="col">Delivery</th><th scope="col">Shipments</th><th scope="col">Average rate</th></tr></thead>
        <tbody>{laneRates.rows.map((row) => <tr key={laneKey(row)}>
          {laneCells(row)}
          <td>
            {formatRate(row.averageRateCents)}
            <div className={styles.barTrack} aria-hidden="true">
              <div className={styles.bar} style={{ width: `${100 * row.averageRateCents / maxRate}%` }} />
            </div>
          </td>
        </tr>)}</tbody>
      </table>
    </section>
    <section className={styles.tableSection} aria-labelledby="transit-times-heading">
      <h2 id="transit-times-heading">Transit times</h2>
      <table aria-labelledby="transit-times-heading">
        <thead><tr><th scope="col">Pickup</th><th scope="col">Delivery</th><th scope="col">Shipments</th><th scope="col">Average transit</th></tr></thead>
        <tbody>{transitTimes.rows.map((row) => <tr key={laneKey(row)}>
          {laneCells(row)}<td>{duration(row.averageTransitSeconds)}</td>
        </tr>)}</tbody>
      </table>
    </section>
    <section className={styles.tableSection} aria-labelledby="carrier-scorecards-heading">
      <h2 id="carrier-scorecards-heading">Carrier scorecards</h2>
      <table aria-labelledby="carrier-scorecards-heading">
        <thead><tr><th scope="col">Carrier</th><th scope="col">Delivered</th><th scope="col">On-time %</th><th scope="col">Average transit</th></tr></thead>
        <tbody>{scorecards.rows.map((row) => <tr key={row.carrierProfileId}>
          <th scope="row">{row.carrierDisplayName}</th><td>{row.deliveredCount}</td>
          <td>{row.onTimePercent.toFixed(1)}%</td><td>{duration(row.averageTransitSeconds)}</td>
        </tr>)}</tbody>
      </table>
    </section>
  </>;
}

export function AnalyticsPage() {
  const [draft, setDraft] = useState(initialRange);
  const [range, setRange] = useState(draft);
  const [source, setSource] = useState<Source>("live");
  const [result, setResult] = useState<Result>();
  const { run, cancel } = useRequestScope();
  const query = new URLSearchParams({
    from: new Date(range.from).toISOString(),
    to: new Date(Date.parse(range.to) + dayMs).toISOString(),
    source,
  }).toString();

  useEffect(() => {
    run(async (signal) => {
      const [laneRates, transitTimes, scorecards] = await Promise.all([
        apiFetch<Report<LaneRate>>(`/analytics/lane-rates?${query}`, { signal }),
        apiFetch<Report<TransitTime>>(`/analytics/transit-times?${query}`, { signal }),
        apiFetch<Report<Scorecard>>(`/analytics/carrier-scorecards?${query}`, { signal }),
      ]);
      return { laneRates: laneRates.data, transitTimes: transitTimes.data, scorecards: scorecards.data };
    }, {
      onSuccess: (reports) => setResult({ query, reports }),
      onError: (error) => setResult({ query, error: error instanceof Error ? error.message : "Could not load analytics." }),
    });
    return cancel;
  }, [query, run, cancel]);

  const current = result?.query === query ? result : undefined;
  return <div className={styles.analytics}>
    <h1>Analytics</h1>
    <form onSubmit={(event) => { event.preventDefault(); setRange(draft); }}>
      <fieldset className={styles.filters}>
        <legend>Delivery dates (UTC)</legend>
        <label>From <input type="date" required value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>To <input type="date" required value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
        <button type="submit">Apply dates</button>
      </fieldset>
      <fieldset className={styles.filters}>
        <legend>Source</legend>
        <label><input type="radio" name="source" checked={source === "live"} onChange={() => setSource("live")} /> Live</label>
        <label><input type="radio" name="source" checked={source === "sample"} onChange={() => setSource("sample")} /> Sample</label>
      </fieldset>
    </form>
    {source === "sample" && <p className={styles.banner}>Sample data</p>}
    {!current ? <p role="status">Loading analytics…</p> : "error" in current ? <p role="alert">{current.error}</p> : <>
      <p>Delivered shipments <strong>{current.reports.laneRates.shipmentCount}</strong></p>
      {current.reports.laneRates.shipmentCount === 0
        ? <p>No delivered shipments match this date range and source.</p>
        : <AnalyticsTables {...current.reports} />}
    </>}
  </div>;
}
