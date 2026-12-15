import type { SupabaseClient } from "@supabase/supabase-js";
import { countryName } from "@/lib/format";
import { AFRICA_COUNTRIES, ALL_AFRICA, BUYER_COUNTRIES, buyersHref, type BuyerCountry } from "./buyers";
import { isCallLogStatus, type CallLogStatus } from "./buyer-logs";

// "Calls by country" on the Dashboard: for each country, how many buyer companies have been called
// and how many are still left. A buyer counts as called once its call log has an entry (the buyer
// row's call_status, kept by a trigger), the same rule as the "Not called yet" filter on the list.
// Every African country is counted on one "All Africa" line (Akshay, 2026-12-15).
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
  /** A country code, "AF" for all of Africa, or "" for the total line. */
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

/** The line a buyer is counted on: its country, or "AF" for every African country. */
export function callProgressGroup(country: string | null): string {
  if (!country) return "";
  return (AFRICA_COUNTRIES as readonly string[]).includes(country) ? ALL_AFRICA : country;
}

function groupName(group: string): string {
  if (group === ALL_AFRICA) return "All Africa";
  return group ? countryName(group) : "No country";
}

/** India, the UAE, then All Africa; anything else after them. */
const GROUP_ORDER = ["IN", "AE", ALL_AFRICA];

/** Counts for India, the UAE and All Africa, and a total line. */
export function summarizeCallProgress(buyers: readonly CallProgressBuyer[]): CallProgress {
  const byGroup = new Map<string, CallProgressRow>();
  const total = emptyRow("", "All countries");
  for (const buyer of buyers) {
    if (buyer.is_scam) continue;
    const group = callProgressGroup(buyer.country);
    let row = byGroup.get(group);
    if (!row) {
      row = emptyRow(group, groupName(group));
      byGroup.set(group, row);
    }
    add(row, buyer);
    add(total, buyer);
  }
  const order = (group: string) => {
    const index = GROUP_ORDER.indexOf(group);
    return index === -1 ? GROUP_ORDER.length : index;
  };
  const countries = [...byGroup.values()].sort((a, b) => order(a.country) - order(b.country) || a.name.localeCompare(b.name));
  return { countries, total };
}

/** Share of a country's buyers called so far, as a whole percent (0 when there are none). */
export function calledPercent(row: Pick<CallProgressRow, "called" | "total">): number {
  return row.total > 0 ? Math.round((row.called / row.total) * 100) : 0;
}

function countryFilter(group: string): BuyerCountry[] {
  if (group === ALL_AFRICA) return [...AFRICA_COUNTRIES];
  return (BUYER_COUNTRIES as readonly string[]).includes(group) ? [group as BuyerCountry] : [];
}

/** Admin > Buyers showing that country's buyers still to call (all countries for the total row). */
export function leftToCallHref(country: string, withNumber = false): string {
  return buyersHref({ country: countryFilter(country), callLog: "none", scam: "hide", has: withNumber ? ["phone", "whatsapp"] : [] });
}

/** Admin > Buyers showing that country's buyers already called, or only those whose latest call had this result. */
export function calledHref(country: string, status?: CallLogStatus): string {
  return buyersHref({ country: countryFilter(country), callLog: status ?? "any", scam: "hide" });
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
