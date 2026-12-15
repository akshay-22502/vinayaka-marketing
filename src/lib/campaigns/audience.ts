import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailedBuyerIds } from "./buyer-campaigns";
import {
  AUDIENCE_COLUMNS,
  SUPPLIER_AUDIENCE_COLUMNS,
  campaignBuyerCountries,
  supplierAsAudience,
  splitAudience,
  type Audience,
  type AudienceBuyer,
  type CampaignAudience,
  type CampaignCountry,
  type RecentlyEmailed,
} from "@/lib/admin/campaigns";

export type CampaignRow = {
  id: string;
  name: string;
  audience: CampaignAudience;
  country: CampaignCountry | null;
  supplier_country: string | null;
  buyer_statuses: string[];
  /** Only buyers who were sent this other campaign (the step before in a series), or null. */
  follows_campaign_id: string | null;
  /** Only buyers no campaign has reached yet (for intros). */
  only_new: boolean;
  /** Leave out buyers who replied (Campaign log or Email log says Replied). */
  skip_replied: boolean;
  notes: string;
  status: "draft" | "sending" | "sent";
  template_id: string | null;
  sent_subject: string | null;
  last_sent_at: string | null;
  created_at: string;
  updated_at: string;
};

export const CAMPAIGN_COLUMNS =
  "id, name, audience, country, supplier_country, buyer_statuses, follows_campaign_id, only_new, skip_replied, notes, status, template_id, sent_subject, last_sent_at, created_at, updated_at";

export type TemplateRow = { id: string; name: string; subject: string; html: string; updated_at: string };

/**
 * The buyers a campaign matches (country and status, never one marked as a scam), split into who gets it now and why the
 * others don't. Runs with the admin's session, so row level security applies.
 */
export async function loadAudience(
  supabase: SupabaseClient,
  campaign: Pick<CampaignRow, "id" | "audience" | "country" | "supplier_country" | "buyer_statuses"> &
    Partial<Pick<CampaignRow, "follows_campaign_id" | "only_new" | "skip_replied">>,
): Promise<Audience> {
  if (campaign.audience === "suppliers") return loadSupplierAudience(supabase, campaign);
  let query = supabase.from("wholesale_buyers").select(AUDIENCE_COLUMNS).in("status", campaign.buyer_statuses).eq("is_scam", false).order("company").order("id");
  const countries = campaignBuyerCountries(campaign.country);
  if (countries) query = query.in("country", countries);
  // Targeting by the logs: intros only reach buyers no campaign has reached; a follow-up only
  // reaches buyers who got the step before; buyers who replied are left out.
  if (campaign.only_new) query = query.is("campaign_status", null);
  if (campaign.skip_replied ?? true) {
    query = query.or("campaign_status.is.null,campaign_status.neq.replied").or("email_status.is.null,email_status.neq.replied");
  }
  // An address that bounced (the latest Email log entry) is not emailed again until that is changed.
  query = query.or("email_status.is.null,email_status.neq.bounced");
  if (campaign.follows_campaign_id) {
    const followed = await emailedBuyerIds(supabase, campaign.follows_campaign_id);
    query = query.in("id", followed.length > 0 ? followed : ["00000000-0000-0000-0000-000000000000"]);
  }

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

/**
 * The suppliers a supplier campaign matches (its country, compared without case, or every country),
 * split the same way as buyers. Suppliers have no status, so buyer statuses play no part.
 */
async function loadSupplierAudience(supabase: SupabaseClient, campaign: Pick<CampaignRow, "id" | "supplier_country">): Promise<Audience> {
  let query = supabase.from("suppliers").select(SUPPLIER_AUDIENCE_COLUMNS).eq("is_scam", false).order("name").order("id");
  if (campaign.supplier_country) query = query.ilike("country", campaign.supplier_country.replace(/[\\%_]/g, (character) => `\\${character}`));

  const [suppliers, sent, recent] = await Promise.all([
    query,
    supabase.from("email_campaign_recipients").select("supplier_id").eq("campaign_id", campaign.id).eq("status", "sent"),
    loadRecentlyEmailed(supabase),
  ]);
  if (suppliers.error) throw new Error(`Could not load the campaign's suppliers: ${suppliers.error.message}`);
  if (sent.error) throw new Error(`Could not load who already had this campaign: ${sent.error.message}`);

  const sentIds = new Set((sent.data ?? []).map((row) => row.supplier_id as string).filter(Boolean));
  const members = ((suppliers.data ?? []) as unknown as Omit<AudienceBuyer, "status">[]).map(supplierAsAudience);
  return splitAudience(members, sentIds, recent);
}

/** Buyers, suppliers and addresses that had an email from us in the last 24 hours (public.buyer_email_log). */
export async function loadRecentlyEmailed(supabase: SupabaseClient): Promise<RecentlyEmailed> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase.from("buyer_email_log").select("buyer_id, supplier_id, email").gt("claimed_at", since);
  if (error) throw new Error(`Could not load who was emailed today: ${error.message}`);
  const rows = (data ?? []) as { buyer_id: string | null; supplier_id: string | null; email: string }[];
  return {
    // Buyer and supplier ids together: they are random UUIDs, so they never collide.
    buyerIds: new Set(rows.flatMap((row) => [row.buyer_id, row.supplier_id]).filter((id): id is string => Boolean(id))),
    emails: new Set(rows.map((row) => row.email.toLowerCase())),
  };
}
