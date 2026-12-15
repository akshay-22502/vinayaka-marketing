import type { SupabaseClient } from "@supabase/supabase-js";
import { countryName } from "@/lib/format";
import { BUYER_COUNTRIES, buyersHref } from "./buyers";
import { isCallLogStatus, type CallLogStatus } from "./buyer-logs";

// "Calls by country" on the Dashboard: for each country, how many buyer companies have been called
// and how many are still left. A buyer counts as called once its call log has an entry (the buyer
// row's call_status, kept by a trigger), the same rule as the "Not called yet" filter on the list.
// Scam companies are left out: nobody should call them.

/** The columns read for each buyer. */
export const CALL_PROGRESS_COLUMNS = "country, call_status, phone, mobile, whatsapp, is_scam";

export type CallProgressBuyer = {
  country: string | null;
  call_status: string | null;
  phone?: string | null;
  mobile?: string | null;
  whatsapp?: string | null;
  is_scam?: boolean | null;
};

export type CallProgressRow = {
  country: string;
  name: string;
  total: number;
  called: number;
  left: number;
  /** Of those left, how many have a phone, mobile or WhatsApp number to call. */
  leftWithNumber: number;
  /** Called buyers by the latest call's outcome. */
  outcomes: Record<CallLogStatus, number>;
};

export type CallProgress = { countries: CallProgressRow[]; total: CallProgressRow };

const filled = (value: string | null | undefined) => (value ?? "").trim() !== "";

function emptyRow(country: string, name: string): CallProgressRow {
  return { country, name, total: 0, called: 0, left: 0, leftWithNumber: 0, outcomes: { answered: 0, no_answer: 0, call_back: 0, wrong_number: 0 } };
}

function add(row: CallProgressRow, buyer: CallProgressBuyer) {
  row.total += 1;
  if (buyer.call_status) {
    row.called += 1;
    if (isCallLogStatus(buyer.call_status)) row.outcomes[buyer.call_status] += 1;
  } else {
    row.left += 1;
    if (filled(buyer.phone) || filled(buyer.mobile) || filled(buyer.whatsapp)) row.leftWithNumber += 1;
  }
}

/** Per-country counts, most buyers left to call first, and a total row. */
export function summarizeCallProgress(buyers: readonly CallProgressBuyer[]): CallProgress {
  const byCountry = new Map<string, CallProgressRow>();
  const total = emptyRow("", "All countries");
  for (const buyer of buyers) {
    if (buyer.is_scam) continue;
    const country = buyer.country ?? "";
    let row = byCountry.get(country);
    if (!row) {
      row = emptyRow(country, country ? countryName(country) : "No country");
      byCountry.set(country, row);
    }
    add(row, buyer);
    add(total, buyer);
  }
  const order = (country: string) => {
    const index = (BUYER_COUNTRIES as readonly string[]).indexOf(country);
    return index === -1 ? BUYER_COUNTRIES.length : index;
  };
  const countries = [...byCountry.values()].sort(
    (a, b) => b.left - a.left || b.total - a.total || order(a.country) - order(b.country) || a.name.localeCompare(b.name),
  );
  return { countries, total };
}

/** Share of a country's buyers called so far, as a whole percent (0 when there are none). */
export function calledPercent(row: Pick<CallProgressRow, "called" | "total">): number {
  return row.total > 0 ? Math.round((row.called / row.total) * 100) : 0;
}

function countryFilter(country: string) {
  return (BUYER_COUNTRIES as readonly string[]).includes(country) ? [country as (typeof BUYER_COUNTRIES)[number]] : [];
}

/** Admin > Buyers showing that country's buyers still to call (all countries for the total row). */
export function leftToCallHref(country: string, withNumber = false): string {
  return buyersHref({ country: countryFilter(country), callLog: "none", scam: "hide", has: withNumber ? ["phone", "whatsapp"] : [] });
}

/** Admin > Buyers showing that country's buyers already called. */
export function calledHref(country: string): string {
  return buyersHref({ country: countryFilter(country), callLog: "any", scam: "hide" });
}

const PAGE = 1000;
const MAX_ROWS = 20_000;

/** Reads every buyer the admin may see (row level security narrows it to their countries) and counts them. */
export async function loadCallProgress(supabase: SupabaseClient): Promise<CallProgress> {
  const buyers: CallProgressBuyer[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabase
      .from("wholesale_buyers")
      .select(CALL_PROGRESS_COLUMNS)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not count buyer calls: ${error.message}`);
    const page = (data ?? []) as CallProgressBuyer[];
    buyers.push(...page);
    if (page.length < PAGE) break;
  }
  return summarizeCallProgress(buyers);
}
