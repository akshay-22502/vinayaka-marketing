import type { SupabaseClient } from "@supabase/supabase-js";
import { emailedBuyerIds } from "@/lib/campaigns/buyer-campaigns";
import { containsPattern, type BuyerFilters } from "./buyers";
import { applyContactFilters } from "./contact-filters";

// The filters of Admin > Buyers as a Supabase query, shared by the list page and its Excel/PDF
// export so the download always holds the same buyers the list shows.

const NO_BUYER = "00000000-0000-0000-0000-000000000000";

/** The buyer ids the Emails and Calls filters need, looked up once per request. */
export type BuyerFilterIds = { emailed: string[]; called: string[] };

export async function loadBuyerFilterIds(supabase: SupabaseClient, filters: BuyerFilters): Promise<BuyerFilterIds> {
  const emailed = filters.campaign ? await emailedBuyerIds(supabase, filters.campaign === "none" || filters.campaign === "any" ? null : filters.campaign) : [];
  let called: string[] = [];
  if (filters.called) {
    const calls = await supabase.from("wholesale_buyer_notes").select("buyer_id").eq("method", "call");
    if (calls.error) throw new Error(`Could not load the logged calls: ${calls.error.message}`);
    called = [...new Set((calls.data ?? []).map((note) => note.buyer_id as string))];
  }
  return { emailed, called };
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
  if (filters.country) next = next.eq("country", filters.country);
  if (filters.city) next = next.eq("city", filters.city);
  if (filters.status) next = next.eq("status", filters.status);
  if (filters.q) next = next.ilike("company", containsPattern(filters.q));
  if (filters.scam) next = next.eq("is_scam", filters.scam === "only");
  if (filters.type === "none") next = next.is("buyer_type_id", null);
  else if (filters.type) next = next.eq("buyer_type_id", filters.type);

  // Emails: buyers sent a given campaign (or any), or never emailed by one.
  if (filters.campaign === "none") {
    if (ids.emailed.length > 0) next = next.not("id", "in", `(${ids.emailed.join(",")})`);
  } else if (filters.campaign) {
    next = next.in("id", ids.emailed.length > 0 ? ids.emailed : [NO_BUYER]);
  }

  // Calls: buyers with a logged phone call, or never called.
  if (filters.called === "yes") next = next.in("id", ids.called.length > 0 ? ids.called : [NO_BUYER]);
  else if (filters.called === "no" && ids.called.length > 0) next = next.not("id", "in", `(${ids.called.join(",")})`);

  return applyContactFilters(next, filters.has) as unknown as Q;
}
