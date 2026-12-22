import type { SupabaseClient } from "@supabase/supabase-js";
import { BUYER_STATUSES, type BuyerStatus } from "./buyers";

// What the Dashboard opens with: the people waiting for an answer, a call or a reminder, and how
// far each buyer is. Read with the admin's own session, so row level security leaves out what they
// may not see.

/** How many names each line shows; the count covers them all. */
const NAMES = 4;

export type NewQuote = { id: string; name: string; company: string | null; country: string; created_at: string };
export type CallBack = { id: string; company: string; call_back_on: string };
export type OpenQuotation = { id: string; quote_number: string; company: string; valid_until: string | null };
export type Waiting<T> = { count: number; first: T[] };

export async function loadNewQuotes(supabase: SupabaseClient): Promise<Waiting<NewQuote>> {
  const { data, error, count } = await supabase
    .from("quote_requests")
    .select("id, name, company, country, created_at", { count: "exact" })
    .eq("status", "new")
    .order("created_at", { ascending: false })
    .limit(NAMES);
  if (error) throw new Error(`Could not count new quote requests: ${error.message}`);
  return { count: count ?? 0, first: (data ?? []) as NewQuote[] };
}

/** Buyers who asked to be called back today or earlier, the longest waiting first. Scam companies are left out. */
export async function loadCallBacks(supabase: SupabaseClient, today: string): Promise<Waiting<CallBack>> {
  const { data, error, count } = await supabase
    .from("wholesale_buyers")
    .select("id, company, call_back_on", { count: "exact" })
    .lte("call_back_on", today)
    .eq("is_scam", false)
    .order("call_back_on")
    .order("company")
    .limit(NAMES);
  if (error) throw new Error(`Could not load the calls to return: ${error.message}`);
  return { count: count ?? 0, first: (data ?? []) as CallBack[] };
}

/** Quotations sent and not answered yet, the ones that run out first at the top. */
export async function loadOpenQuotations(supabase: SupabaseClient): Promise<Waiting<OpenQuotation>> {
  const { data, error, count } = await supabase
    .from("sales_quotations")
    .select("id, quote_number, company, valid_until", { count: "exact" })
    .eq("status", "sent")
    .order("valid_until", { ascending: true, nullsFirst: false })
    .limit(NAMES);
  if (error) throw new Error(`Could not load the open quotations: ${error.message}`);
  return { count: count ?? 0, first: (data ?? []) as OpenQuotation[] };
}

/** How many buyers are at each company status, scam companies left out. */
export async function loadBuyerStages(supabase: SupabaseClient): Promise<Record<BuyerStatus, number>> {
  const counts = await Promise.all(
    BUYER_STATUSES.map(async (status) => {
      const { count, error } = await supabase.from("wholesale_buyers").select("id", { count: "exact", head: true }).eq("status", status).eq("is_scam", false);
      if (error) throw new Error(`Could not count the buyers by status: ${error.message}`);
      return [status, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counts) as Record<BuyerStatus, number>;
}
