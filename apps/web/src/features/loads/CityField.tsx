"use client";

import { MapPin } from "lucide-react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "../../components/ui/combobox";
import { Field } from "../ui/field";
import { cities } from "./cities";
import type { City } from "./types";

const cityLabel = ([city, region]: City) => `${city}, ${region}`;
// The combobox takes an array value for a multiple selection, so it works with labels rather than the city tuples.
const byLabel = new Map<string, City>(cities.map((city) => [cityLabel(city), city]));
const labels = [...byLabel.keys()];

export function CityField({ label, value, onChange, error }: { label: string; value?: City; onChange: (city: City | undefined) => void; error?: string }) {
  const chosen = value && cityLabel(value);
  // A saved city that is no longer on the list can still be kept.
  const items = !chosen || byLabel.has(chosen) ? labels : [chosen, ...labels];
  return <Field label={label} error={error}>
    {(control) => <Combobox items={items} value={chosen ?? null} onValueChange={(next) => onChange(next === chosen ? value : byLabel.get(next ?? ""))} autoHighlight>
      <div className="relative">
        <MapPin aria-hidden="true" className="pointer-events-none absolute top-3.75 left-3.5 size-4 text-ink-muted" />
        <ComboboxInput {...control} placeholder="Search a city" autoComplete="off" className="pl-10" />
      </div>
      <ComboboxContent>
        <ComboboxEmpty>No city matches that search</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => <ComboboxItem key={item} value={item}><span>{item.slice(0, -4)}</span><span className="text-xs text-ink-muted">{item.slice(-2)}</span></ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>}
  </Field>;
}
