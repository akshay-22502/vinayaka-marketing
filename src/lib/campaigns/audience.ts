import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AUDIENCE_COLUMNS,
  campaignBuyerCountries,
  splitAudience,
  type Audience,
  type AudienceBuyer,
  type CampaignCountry,
  type RecentlyEmailed,
} from "@/lib/admin/campaigns";

export type CampaignRow = {
  id: string;
  name: string;
  country: CampaignCountry | null;
  buyer_statuses: string[];
  notes: string;
  status: "draft" | "sending" | "sent";
  template_id: string | null;
  sent_subject: string | null;
  last_sent_at: string | null;
  created_at: string;
  updated_at: string;
};

export const CAMPAIGN_COLUMNS =
  "id, name, country, buyer_statuses, notes, status, template_id, sent_subject, last_sent_at, created_at, updated_at";

export type TemplateRow = { id: string; name: string; subject: string; html: string; updated_at: string };

/**
 * The buyers a campaign matches (country and status), split into who gets it now and why the
 * others don't. Runs with the admin's session, so row level security applies.
 */
export async function loadAudience(supabase: SupabaseClient, campaign: Pick<CampaignRow, "id" | "country" | "buyer_statuses">): Promise<Audience> {
  let query = supabase.from("wholesale_buyers").select(AUDIENCE_COLUMNS).in("status", campaign.buyer_statuses).order("company").order("id");
  const countries = campaignBuyerCountries(campaign.country);
  if (countries) query = query.in("country", countries);

  const [buyers, sent, recent] = await Promise.all([
    query,
    supabase.from("email_campaign_recipients").select("buyer_id").eq("campaign_id", campaign.id).eq("status", "sent"),
    loadRecentlyEmailed(supabase),
  ]);
  if (buyers.error) throw new Error(`Could not load the campaign's buyers: ${buyers.error.message}`);
  if (sent.error) throw new Error(`Could not load who already had this campaign: ${sent.error.message}`);

  const sentIds = new Set((sent.data ?? []).map((row) => row.buyer_id as string).filter(Boolean));
  return splitAudience((buyers.data ?? []) as AudienceBuyer[], sentIds, recent);
}

/** Buyers and addresses that had an email from us in the last 24 hours (public.buyer_email_log). */
export async function loadRecentlyEmailed(supabase: SupabaseClient): Promise<RecentlyEmailed> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase.from("buyer_email_log").select("buyer_id, email").gt("claimed_at", since);
  if (error) throw new Error(`Could not load who was emailed today: ${error.message}`);
  const rows = (data ?? []) as { buyer_id: string | null; email: string }[];
  return {
    buyerIds: new Set(rows.map((row) => row.buyer_id).filter((id): id is string => Boolean(id))),
    emails: new Set(rows.map((row) => row.email.toLowerCase())),
  };
}
