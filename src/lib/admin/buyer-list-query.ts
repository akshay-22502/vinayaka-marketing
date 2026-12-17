import type { SupabaseClient } from "@supabase/supabase-js";
import { emailedBuyerIds } from "@/lib/campaigns/buyer-campaigns";
import { containsPattern, type BuyerFilters } from "./buyers";
import { BUYER_SORT_COLUMNS, sortBuyers, type BuyerSortRow } from "./buyer-sort";
import { applyContactFilters } from "./contact-filters";

// The filters of Admin > Buyers as a Supabase query, shared by the list page and its Excel/PDF
// export so the download always holds the same buyers the list shows.

const NO_BUYER = "00000000-0000-0000-0000-000000000000";

/** The buyer ids the Campaign filter needs, looked up once per request. */
export type BuyerFilterIds = { emailed: string[] };

export async function loadBuyerFilterIds(supabase: SupabaseClient, filters: BuyerFilters): Promise<BuyerFilterIds> {
  const emailed = filters.campaign ? await emailedBuyerIds(supabase, filters.campaign === "none" || filters.campaign === "any" ? null : filters.campaign) : [];
  return { emailed };
}

/** The filter methods used here, each returning the same kind of query. */
type Chain = {
  eq: (column: string, value: string | boolean) => Chain;
  neq: (column: string, value: string) => Chain;
  or: (filters: string) => Chain;
  in: (column: string, values: string[]) => Chain;
  not: (column: string, operator: string, value: string) => Chain;
  ilike: (column: string, pattern: string) => Chain;
  is: (column: string, value: null) => Chain;
};

/** Narrows a query on wholesale_buyers to the buyers matching every filter of the list. */
export function applyBuyerFilters<Q>(query: Q, filters: BuyerFilters, ids: BuyerFilterIds): Q {
  // Typed loosely on purpose: matching Supabase's query builder against a self-referencing
  // generic makes TypeScript give up ("excessively deep"). Every method used returns the builder.
  let next = query as unknown as Chain;
  // Several countries: a buyer in any of them.
  if (filters.country.length === 1) next = next.eq("country", filters.country[0]);
  else if (filters.country.length > 1) next = next.in("country", filters.country);
  if (filters.city) next = next.eq("city", filters.city);
  if (filters.status) next = next.eq("status", filters.status);
  if (filters.q) next = next.ilike("company", containsPattern(filters.q));
  if (filters.scam) next = next.eq("is_scam", filters.scam === "only");
  // Google Maps link: filled in by a lookup, so a buyer without one has null (or "").
  if (filters.maps === "has") next = next.not("google_maps_url", "is", "null").neq("google_maps_url", "");
  else if (filters.maps === "none") next = next.or('google_maps_url.is.null,google_maps_url.eq.""');
  if (filters.type === "none") next = next.is("buyer_type_id", null);
  else if (filters.type) next = next.eq("buyer_type_id", filters.type);
  if (filters.priority === "none") next = next.is("priority", null);
  else if (filters.priority) next = next.eq("priority", filters.priority);

  // Emails: buyers sent a given campaign (or any), or never emailed by one.
  if (filters.campaign === "none") {
    if (ids.emailed.length > 0) next = next.not("id", "in", `(${ids.emailed.join(",")})`);
  } else if (filters.campaign) {
    next = next.in("id", ids.emailed.length > 0 ? ids.emailed : [NO_BUYER]);
  }

  // The email, call and campaign logs: the latest status each one has, kept on the buyer row.
  next = applyLogFilter(next, "email_status", filters.emailLog);
  next = applyLogFilter(next, "call_status", filters.callLog);
  next = applyLogFilter(next, "campaign_status", filters.campaignLog);

  return applyContactFilters(next, filters.has) as unknown as Q;
}

function applyLogFilter(query: Chain, column: string, filter: string): Chain {
  if (filter === "") return query;
  if (filter === "none") return query.is(column, null);
  if (filter === "any") return query.not(column, "is", "null");
  return query.eq(column, filter);
}

/** Supabase returns at most 1000 rows a request, so the sort keys are read in pages. */
const SORT_PAGE = 1000;
/** A safety stop: the list is nowhere near this long. */
const SORT_MAX_ROWS = 20_000;

/**
 * Every buyer matching the filters, in the order of a column other than Company, as ids. Only the
 * few columns the sort needs are read, so this stays light for the few hundred buyers on the list.
 */
export async function sortedBuyerIds(supabase: SupabaseClient, filters: BuyerFilters, ids: BuyerFilterIds): Promise<string[]> {
  const rows: BuyerSortRow[] = [];
  for (let from = 0; from < SORT_MAX_ROWS; from += SORT_PAGE) {
    const result = await applyBuyerFilters(
      supabase.from("wholesale_buyers").select(BUYER_SORT_COLUMNS).order("id").range(from, from + SORT_PAGE - 1),
      filters,
      ids,
    );
    if (result.error) throw new Error(`Could not sort buyers: ${result.error.message}`);
    const page = (result.data ?? []) as unknown as BuyerSortRow[];
    rows.push(...page);
    if (page.length < SORT_PAGE) break;
  }
  return sortBuyers(rows, filters.sort, filters.dir).map((row) => row.id);
}
