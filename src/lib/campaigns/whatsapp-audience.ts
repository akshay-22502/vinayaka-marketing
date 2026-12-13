import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { campaignBuyerCountries, type CampaignAudience, type CampaignCountry } from "@/lib/admin/campaigns";
import { splitWhatsappAudience, type WhatsappAudience, type WhatsappMember } from "@/lib/admin/whatsapp";

export type WhatsappCampaignRow = {
  id: string;
  name: string;
  audience: CampaignAudience;
  country: CampaignCountry | null;
  supplier_country: string | null;
  buyer_statuses: string[];
  /** Only buyers of these types; empty for every type. */
  buyer_type_ids: string[];
  message: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export const WHATSAPP_CAMPAIGN_COLUMNS = "id, name, audience, country, supplier_country, buyer_statuses, buyer_type_ids, message, notes, created_at, updated_at";

const BUYER_COLUMNS = "id, company, country, contact_person, city, whatsapp, mobile";
const SUPPLIER_COLUMNS = "id, company:name, country, contact_person, city, whatsapp, mobile";

/** Who already had a campaign: buyer or supplier ids from its recipients log. */
async function doneIds(supabase: SupabaseClient, campaignId: string, column: "buyer_id" | "supplier_id"): Promise<Set<string>> {
  const result = await supabase.from("whatsapp_campaign_recipients").select(column).eq("campaign_id", campaignId);
  if (result.error) throw new Error(`Could not load who already had this message: ${result.error.message}`);
  return new Set(((result.data ?? []) as Record<string, string | null>[]).map((row) => row[column]).filter((id): id is string => Boolean(id)));
}

/**
 * The buyers (by country, status and type) or suppliers (by country) a WhatsApp campaign matches, never
 * one marked as a scam, split into who to message now, who has no number and who is done.
 * Runs with the admin's session, so row level security (and the admin's countries) applies.
 */
export async function loadWhatsappAudience(
  supabase: SupabaseClient,
  campaign: Pick<WhatsappCampaignRow, "id" | "audience" | "country" | "supplier_country" | "buyer_statuses" | "buyer_type_ids" | "message">,
): Promise<WhatsappAudience> {
  if (campaign.audience === "suppliers") {
    let query = supabase.from("suppliers").select(SUPPLIER_COLUMNS).eq("is_scam", false).order("name").order("id");
    if (campaign.supplier_country) query = query.ilike("country", campaign.supplier_country.replace(/[\\%_]/g, (character) => `\\${character}`));
    const [suppliers, done] = await Promise.all([query, doneIds(supabase, campaign.id, "supplier_id")]);
    if (suppliers.error) throw new Error(`Could not load the campaign's suppliers: ${suppliers.error.message}`);
    return splitWhatsappAudience((suppliers.data ?? []) as unknown as WhatsappMember[], done, campaign.message);
  }
  let query = supabase.from("wholesale_buyers").select(BUYER_COLUMNS).in("status", campaign.buyer_statuses).eq("is_scam", false).order("company").order("id");
  const countries = campaignBuyerCountries(campaign.country);
  if (countries) query = query.in("country", countries);
  if (campaign.buyer_type_ids?.length) query = query.in("buyer_type_id", campaign.buyer_type_ids);
  const [buyers, done] = await Promise.all([query, doneIds(supabase, campaign.id, "buyer_id")]);
  if (buyers.error) throw new Error(`Could not load the campaign's buyers: ${buyers.error.message}`);
  return splitWhatsappAudience((buyers.data ?? []) as WhatsappMember[], done, campaign.message);
}
