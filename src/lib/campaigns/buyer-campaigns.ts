import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sentCampaignsByBuyer, type SentCampaign } from "@/lib/admin/buyers";

// Which campaign emails each buyer has had, read from the campaign recipients log (only rows with
// status "sent"). Feeds the Campaign filter and the "Emailed" line on Admin > Buyers.

const PAGE = 1000;

/** Campaigns that have been sent at least once, newest send first, for the Campaign filter. */
export async function sentCampaignOptions(supabase: SupabaseClient): Promise<{ id: string; name: string }[]> {
  const result = await supabase
    .from("email_campaigns")
    .select("id, name")
    .not("last_sent_at", "is", null)
    .order("last_sent_at", { ascending: false });
  if (result.error) {
    console.error("Could not load the sent campaigns", result.error);
    return [];
  }
  return (result.data ?? []) as { id: string; name: string }[];
}

/**
 * The ids of buyers sent a campaign email: one campaign's when an id is given, any campaign's
 * otherwise. Read page by page, so a long log is never cut at the API's row limit.
 */
export async function emailedBuyerIds(supabase: SupabaseClient, campaignId: string | null): Promise<string[]> {
  const ids = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from("email_campaign_recipients").select("buyer_id").eq("status", "sent").order("id").range(from, from + PAGE - 1);
    if (campaignId) query = query.eq("campaign_id", campaignId);
    const result = await query;
    if (result.error) throw new Error(`Could not load who was emailed: ${result.error.message}`);
    const rows = (result.data ?? []) as { buyer_id: string | null }[];
    for (const row of rows) if (row.buyer_id) ids.add(row.buyer_id);
    if (rows.length < PAGE) break;
  }
  return [...ids];
}

/** The sent campaign emails of these buyers, newest first. A failed lookup only leaves them empty. */
export async function sentCampaignsFor(supabase: SupabaseClient, buyerIds: readonly string[]): Promise<Map<string, SentCampaign[]>> {
  if (buyerIds.length === 0) return new Map();
  const [recipients, campaigns] = await Promise.all([
    supabase.from("email_campaign_recipients").select("buyer_id, campaign_id, sent_at, tracked, opened_at, clicked_at").eq("status", "sent").in("buyer_id", buyerIds),
    supabase.from("email_campaigns").select("id, name"),
  ]);
  if (recipients.error || campaigns.error) {
    console.error("Could not load the buyers' campaign emails", recipients.error ?? campaigns.error);
    return new Map();
  }
  const names = new Map(((campaigns.data ?? []) as { id: string; name: string }[]).map((row) => [row.id, row.name]));
  return sentCampaignsByBuyer(
    (recipients.data ?? []) as { buyer_id: string | null; campaign_id: string; sent_at: string | null; tracked: boolean; opened_at: string | null; clicked_at: string | null }[],
    names,
  );
}
