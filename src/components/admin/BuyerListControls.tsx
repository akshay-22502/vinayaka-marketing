"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { buyerCountriesParam, buyersHref, type BuyerFilters } from "@/lib/admin/buyers";
import { contactFiltersParam } from "@/lib/admin/contact-filters";

// The search box and City filter on the buyers list. The list updates as you type (after a short
// pause) and as soon as a city is picked, by replacing the address, so the server page reloads the
// rows and Back still leaves the list. Without JavaScript the form still submits as a normal GET.

const SEARCH_DELAY_MS = 300;

const control =
  "block min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 text-base text-slate-900 placeholder:text-slate-500 focus:border-navy";

type Props = {
  filters: BuyerFilters;
  /** The cities to offer, already narrowed to the ticked countries. */
  cities: readonly string[];
};

export function BuyerListControls({ filters, cities }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(filters.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // A link elsewhere on the page (Clear filters, a country) can change the search; follow it
  // unless the admin is typing in the box right now.
  useEffect(() => {
    if (document.activeElement !== input.current) setText(filters.q);
  }, [filters.q]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function go(next: Partial<BuyerFilters>) {
    const href = buyersHref({ ...filters, q: text.trim(), ...next, page: 1 });
    startTransition(() => router.replace(href, { scroll: false }));
  }

  function onType(value: string) {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (value.trim() !== filters.q) go({ q: value.trim() });
    }, SEARCH_DELAY_MS);
  }

  return (
    <form
      action="/admin/buyers"
      method="get"
      role="search"
      aria-busy={pending}
      className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,13rem)]"
      onSubmit={(event) => {
        event.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        go({ q: text.trim() });
      }}
    >
      {filters.country.length > 0 ? <input type="hidden" name="country" value={buyerCountriesParam(filters.country)} /> : null}
      {filters.status ? <input type="hidden" name="status" value={filters.status} /> : null}
      {filters.campaign ? <input type="hidden" name="campaign" value={filters.campaign} /> : null}
      {filters.has.length > 0 ? <input type="hidden" name="has" value={contactFiltersParam(filters.has)} /> : null}
      {filters.emailLog ? <input type="hidden" name="email_log" value={filters.emailLog} /> : null}
      {filters.callLog ? <input type="hidden" name="call_log" value={filters.callLog} /> : null}
      {filters.campaignLog ? <input type="hidden" name="campaign_log" value={filters.campaignLog} /> : null}
      {filters.scam ? <input type="hidden" name="scam" value={filters.scam} /> : null}
      {filters.maps ? <input type="hidden" name="maps" value={filters.maps} /> : null}
      {filters.type ? <input type="hidden" name="type" value={filters.type} /> : null}
      {filters.priority ? <input type="hidden" name="priority" value={filters.priority} /> : null}
      {filters.sort !== "company" ? <input type="hidden" name="sort" value={filters.sort} /> : null}
      {filters.dir === "desc" ? <input type="hidden" name="dir" value="desc" /> : null}
      <div className="relative min-w-0">
        <label htmlFor="buyer-search" className="sr-only">
          Search by company
        </label>
        <SearchIcon />
        <input
          ref={input}
          id="buyer-search"
          name="q"
          type="search"
          value={text}
          onChange={(event) => onType(event.target.value)}
          maxLength={100}
          autoComplete="off"
          placeholder="Search by company"
          className={`${control} pr-3 pl-10`}
        />
      </div>
      <div className="min-w-0">
        <label htmlFor="buyer-city" className="sr-only">
          City
        </label>
        <select
          id="buyer-city"
          name="city"
          value={filters.city}
          onChange={(event) => go({ city: event.target.value })}
          className={`${control} px-3`}
        >
          <option value="">All cities</option>
          {cities.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
          {filters.city !== "" && !cities.includes(filters.city) ? <option value={filters.city}>{filters.city}</option> : null}
        </select>
      </div>
      <noscript>
        <button type="submit" className="btn btn-secondary">
          Search
        </button>
      </noscript>
    </form>
  );
}

/** A magnifier inside the left edge of a search box. */
export function SearchIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-slate-500">
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="m13 13 4 4" strokeLinecap="round" />
    </svg>
  );
}
