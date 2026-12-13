"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseInput } from "@/lib/admin/schemas";
import { whatsappCampaignFormInput, whatsappCampaignSchema } from "@/lib/admin/whatsapp";
import { WHATSAPP_CAMPAIGN_COLUMNS, loadWhatsappAudience, type WhatsappCampaignRow } from "@/lib/campaigns/whatsapp-audience";

// WhatsApp campaigns. Nothing is sent from here: the admin's phone opens WhatsApp with the message
// and the admin taps Send. These actions save campaigns and record who was messaged. Everything
// runs with the admin's own session, so row level security is the real permission check.

const BAD_CAMPAIGN_MESSAGE = "This campaign could not be found. Reload the page and try again.";

function refresh(): void {
  revalidatePath("/admin/whatsapp", "layout");
  revalidatePath("/admin/buyers", "layout");
  revalidatePath("/admin/suppliers", "layout");
}

/** Creates a campaign (then opens it), or saves the one named by the form's hidden `id`. */
export async function saveWhatsappCampaign(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("campaigns", "edit");
  const rawId = form.get("id");
  const parsed = parseInput(whatsappCampaignSchema, whatsappCampaignFormInput(form));
  if (!parsed.ok) return failure(parsed.errors);

  if (rawId === null || rawId === "") {
    const inserted = await supabase.from("whatsapp_campaigns").insert(parsed.data).select("id").single();
    if (inserted.error) return dbFailure(inserted.error);
    refresh();
    redirect(`/admin/whatsapp/${(inserted.data as { id: string }).id}`);
  }

  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  const updated = await supabase.from("whatsapp_campaigns").update(parsed.data).eq("id", rawId).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh();
  return { ok: true };
}

/** Deletes a campaign and its record of who was messaged. */
export async function deleteWhatsappCampaign(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("campaigns", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  const { error } = await supabase.from("whatsapp_campaigns").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

/**
 * Records that WhatsApp was opened for this buyer (or supplier) with the campaign's message. The
 * number and message are worked out again here from the database, never taken from the browser.
 * Tapping twice records it once.
 */
export async function markWhatsappSent(campaignId: unknown, memberId: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("campaigns", "edit");
  if (typeof campaignId !== "string" || !UUID_PATTERN.test(campaignId)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  if (typeof memberId !== "string" || !UUID_PATTERN.test(memberId)) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });

  const loaded = await supabase.from("whatsapp_campaigns").select(WHATSAPP_CAMPAIGN_COLUMNS).eq("id", campaignId).maybeSingle();
  if (loaded.error) return dbFailure(loaded.error);
  if (!loaded.data) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  const campaign = loaded.data as WhatsappCampaignRow;

  const audience = await loadWhatsappAudience(supabase, campaign);
  if (audience.done.some((member) => member.id === memberId)) return { ok: true };
  const member = audience.ready.find((candidate) => candidate.id === memberId);
  if (!member) return failure({ [FORM_ERROR]: "This contact is no longer in the campaign, or has no WhatsApp number. Reload the page." });

  const column = campaign.audience === "suppliers" ? "supplier_id" : "buyer_id";
  const inserted = await supabase.from("whatsapp_campaign_recipients").insert({
    campaign_id: campaign.id,
    [column]: member.id,
    company: member.company.slice(0, 300),
    phone: member.number,
    message: member.text.slice(0, 4000),
  });
  // A second tap, from another window, is already recorded.
  if (inserted.error && inserted.error.code !== "23505") return dbFailure(inserted.error);
  refresh();
  return { ok: true };
}

/** Takes a contact off the done list (they were not actually messaged), so they show to message again. */
export async function undoWhatsappSent(recipientId: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("campaigns", "edit");
  if (typeof recipientId !== "string" || !UUID_PATTERN.test(recipientId)) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  const { error } = await supabase.from("whatsapp_campaign_recipients").delete().eq("id", recipientId);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}
