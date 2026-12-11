"use client";

import { useState } from "react";
import { TEAM_COUNTRIES, supplierCountryName } from "@/lib/admin/access";
import { AFRICA_COUNTRIES } from "@/lib/admin/buyers";
import { countryName } from "@/lib/format";
import { useFormErrors } from "../EntityForm";

function label(code: string): string {
  return supplierCountryName(code) ?? countryName(code);
}

const AFRICA = new Set<string>(AFRICA_COUNTRIES);
const GROUPS = [
  { title: "India and the UAE", codes: TEAM_COUNTRIES.filter((code) => code === "IN" || code === "AE") },
  { title: "Africa", codes: TEAM_COUNTRIES.filter((code) => AFRICA.has(code)) },
  { title: "Supplier countries", codes: TEAM_COUNTRIES.filter((code) => code !== "IN" && code !== "AE" && !AFRICA.has(code)) },
];

/**
 * Which countries' data a person sees: all, or the ticked ones (several allowed). Buyers, quote
 * requests and quotations follow the buyer's country, suppliers and supplier quotes the supplier's,
 * purchases where the goods go.
 */
export function CountriesField({ countries }: { countries: string[] | null }) {
  const errors = useFormErrors();
  const [mode, setMode] = useState<"all" | "some">(countries === null ? "all" : "some");
  const [ticked, setTicked] = useState<Set<string>>(new Set(countries ?? []));

  function toggle(code: string, on: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });
  }

  function toggleGroup(codes: readonly string[], on: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      for (const code of codes) {
        if (on) next.add(code);
        else next.delete(code);
      }
      return next;
    });
  }

  const radio = "flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-slate-800";
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold text-slate-800">Countries they see</legend>
      <p className="mt-0.5 text-sm text-slate-600">
        Buyers, people, quote requests, quotations and campaign emails follow the buyer&apos;s country; suppliers and supplier quotes
        the supplier&apos;s; purchases where the goods go. In the Inbox they only see emails with those buyers and suppliers.
      </p>
      <div className="mt-2 space-y-1">
        <label className={radio}>
          <input type="radio" name="country_mode" value="all" checked={mode === "all"} onChange={() => setMode("all")} className="size-5 accent-navy" />
          All countries
        </label>
        <label className={radio}>
          <input type="radio" name="country_mode" value="some" checked={mode === "some"} onChange={() => setMode("some")} className="size-5 accent-navy" />
          Only some countries
        </label>
      </div>
      {errors.country_mode ? <p className="mt-1 text-sm font-medium text-red-700">{errors.country_mode}</p> : null}

      <div hidden={mode === "all"} className="mt-3 space-y-4">
        {GROUPS.map((group) => {
          const all = group.codes.every((code) => ticked.has(code));
          return (
            <div key={group.title}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold tracking-wide text-slate-500 uppercase">{group.title}</p>
                {group.codes.length > 2 ? (
                  <button type="button" onClick={() => toggleGroup(group.codes, !all)} className="min-h-11 px-2 text-sm font-semibold text-navy underline underline-offset-4">
                    {all ? "Untick all" : "Tick all"}
                  </button>
                ) : null}
              </div>
              <ul className="mt-1 grid grid-cols-1 gap-x-2 rounded-md border border-slate-300 bg-white px-1 sm:grid-cols-2">
                {group.codes.map((code) => (
                  <li key={code}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-2 text-sm text-slate-800">
                      <input
                        type="checkbox"
                        name="countries"
                        value={code}
                        checked={ticked.has(code)}
                        onChange={(event) => toggle(code, event.target.checked)}
                        className="size-5 shrink-0 accent-navy"
                      />
                      {label(code)}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {errors.countries ? (
          <p role="alert" className="text-sm font-medium text-red-700">
            {errors.countries}
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
