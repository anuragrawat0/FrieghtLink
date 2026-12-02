#!/usr/bin/env node
// Builds a small state-to-state truck flow summary from the BTS Freight Analysis Framework (FAF6).
//
// Source: U.S. DOT Bureau of Transportation Statistics, FAF Version 6, base year 2022.
//         https://www.bts.gov/faf  (file FAF6_0.csv, metadata FAF6_Metadata.xlsx)
//
// Usage:  node scripts/faf/build-faf-lanes.mjs <path/to/FAF6_0.csv> [out.json]
// Output: apps/api/src/modules/analytics/data/faf-truck-lanes.json (default)
//
// Rules:
//   - Keep rows whose domestic mode is truck (dms_mode = 1). This includes the domestic
//     truck leg of imports and exports (trade_type 1, 2 and 3).
//   - Aggregate FAF zones to states: the first two digits of dms_orig / dms_dest are the
//     state FIPS code.
//   - tons_2022 is thousand short tons; value_2022 is million 2022 dollars.
//   - Keep the top commodity (SCTG2) by tons for each state pair.
// The raw CSV is ~76 MB and must not be committed; only this script and its JSON output are.

import { createReadStream, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";

const [, , input, output = "apps/api/src/modules/analytics/data/faf-truck-lanes.json"] = process.argv;
if (!input) {
  console.error("Usage: node scripts/faf/build-faf-lanes.mjs <FAF6_0.csv> [out.json]");
  process.exit(1);
}

const STATES = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE",
  "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA",
  "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN",
  "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM",
  "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI",
  "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA",
  "54": "WV", "55": "WI", "56": "WY",
};

const SCTG2 = {
  "01": "Live animals/fish", "02": "Cereal grains", "03": "Other ag prods.", "04": "Animal feed",
  "05": "Meat/seafood", "06": "Milled grain prods.", "07": "Other foodstuffs", "08": "Alcoholic beverages",
  "09": "Tobacco prods.", "10": "Building stone", "11": "Natural sands", "12": "Gravel",
  "13": "Nonmetallic minerals", "14": "Metallic ores", "15": "Coal", "16": "Crude petroleum",
  "17": "Gasoline", "18": "Fuel oils", "19": "Natural gas and other fossil products", "20": "Basic chemicals",
  "21": "Pharmaceuticals", "22": "Fertilizers", "23": "Chemical prods.", "24": "Plastics/rubber",
  "25": "Logs", "26": "Wood prods.", "27": "Newsprint/paper", "28": "Paper articles",
  "29": "Printed prods.", "30": "Textiles/leather", "31": "Nonmetal min. prods.", "32": "Base metals",
  "33": "Articles-base metal", "34": "Machinery", "35": "Electronics", "36": "Motorized vehicles",
  "37": "Transport equip.", "38": "Precision instruments", "39": "Furniture", "40": "Misc. mfg. prods.",
  "41": "Waste/scrap", "43": "Mixed freight", "99": "Unknown",
};

const lanes = new Map();
let header;
let rows = 0;
let kept = 0;

const rl = createInterface({ input: createReadStream(input), crlfDelay: Infinity });
for await (const line of rl) {
  if (!header) {
    header = Object.fromEntries(line.split(",").map((name, i) => [name.trim(), i]));
    for (const col of ["dms_orig", "dms_dest", "dms_mode", "sctg2", "tons_2022", "value_2022"]) {
      if (!(col in header)) throw new Error(`Missing column ${col}`);
    }
    continue;
  }
  rows++;
  const f = line.split(",");
  if (f[header.dms_mode] !== "1") continue;
  const o = STATES[f[header.dms_orig].slice(0, 2)];
  const d = STATES[f[header.dms_dest].slice(0, 2)];
  if (!o || !d) continue;
  const tons = Number(f[header.tons_2022]) || 0;
  const value = Number(f[header.value_2022]) || 0;
  const key = `${o}-${d}`;
  let lane = lanes.get(key);
  if (!lane) lanes.set(key, (lane = { tons: 0, value: 0, byCommodity: new Map() }));
  lane.tons += tons;
  lane.value += value;
  const c = f[header.sctg2];
  lane.byCommodity.set(c, (lane.byCommodity.get(c) ?? 0) + tons);
  kept++;
}

const out = [];
for (const [key, lane] of lanes) {
  const [origin, destination] = key.split("-");
  let top = null;
  for (const [c, t] of lane.byCommodity) if (!top || t > top[1]) top = [c, t];
  out.push({
    o: origin,
    d: destination,
    kt: Math.round(lane.tons * 10) / 10, // thousand short tons, 2022
    musd: Math.round(lane.value), // million 2022 dollars
    top: top ? SCTG2[top[0]] ?? top[0] : null,
  });
}
out.sort((a, b) => a.o.localeCompare(b.o) || a.d.localeCompare(b.d));

const doc = {
  source: "U.S. DOT Bureau of Transportation Statistics, Freight Analysis Framework Version 6 (FAF6), base year 2022",
  url: "https://www.bts.gov/faf",
  mode: "Truck (domestic leg, includes import/export truck legs)",
  units: { kt: "thousand short tons", musd: "million 2022 US dollars" },
  generatedFrom: "FAF6_0.csv",
  lanes: out,
};

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(doc));
console.log(`Read ${rows} rows, kept ${kept} truck rows, wrote ${out.length} state pairs to ${output}`);
