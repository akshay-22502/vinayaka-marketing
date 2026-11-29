"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import {
  AUDIENCE_COLUMNS,
  CAMPAIGN_REPLY_TO,
  SAMPLE_MERGE_VALUES,
  campaignFormInput,
  campaignSchema,
  fillMergeTags,
  firstEmail,
  htmlToText,
  mergeValuesFor,
  oneClickUnsubscribeUrl,
  templateSchema,
  type AudienceBuyer,
} from "@/lib/admin/campaigns";
import { dbFailure } from "@/lib/admin/crud";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm, parseInput } from "@/lib/admin/schemas";
import { CAMPAIGN_COLUMNS, loadAudience, type CampaignRow, type TemplateRow } from "@/lib/campaigns/audience";
import { addUtmTags, campaignTag } from "@/lib/campaigns/tracking";
import { NOT_CONFIGURED_MESSAGE, campaignSendingReady, sendCampaignEmails, type CampaignEmail } from "@/lib/campaigns/sender";
import { env } from "@/lib/env";

// Campaigns and their email templates. Everything runs with the admin's own session, so row level
// security is the real permission check. Only admin pages are refreshed.

const BAD_TEMPLATE_MESSAGE = "This template could not be found. Reload the page and try again.";
const BAD_CAMPAIGN_MESSAGE = "This campaign could not be found. Reload the page and try again.";
/** A send that has not finished after this long is taken to have crashed, and may be started again. */
const STUCK_SEND_MS = 10 * 60 * 1000;

function refresh(): void {
  revalidatePath("/admin/campaigns", "layout");
}

// Templates --------------------------------------------------------------------------------------

/** Creates a template (then opens it), or saves the one named by the form's hidden `id`. */
export async function saveTemplate(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  const rawId = form.get("id");
  const parsed = parseForm(templateSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  if (rawId === null || rawId === "") {
    const inserted = await supabase.from("email_templates").insert(parsed.data).select("id").single();
    if (inserted.error) return dbFailure(inserted.error);
    refresh();
    redirect(`/admin/campaigns/templates/${(inserted.data as { id: string }).id}`);
  }

  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  const updated = await supabase.from("email_templates").update(parsed.data).eq("id", rawId).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh();
  return { ok: true };
}

/** Deletes a template. Campaigns sent with it keep their own copy of what went out. */
export async function deleteTemplate(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  const { error } = await supabase.from("email_templates").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

/** Sends one copy of a template, filled with example values, to our own inbox. */
export async function sendTestEmail(templateId: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  if (typeof templateId !== "string" || !UUID_PATTERN.test(templateId)) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  if (!campaignSendingReady()) return failure({ [FORM_ERROR]: NOT_CONFIGURED_MESSAGE });

  const loaded = await supabase.from("email_templates").select("id, subject, html").eq("id", templateId).maybeSingle();
  if (loaded.error) return dbFailure(loaded.error);
  if (!loaded.data) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  const template = loaded.data as Pick<TemplateRow, "subject" | "html">;

  const html = fillMergeTags(template.html, SAMPLE_MERGE_VALUES, { html: true });
  const [outcome] = await sendCampaignEmails([
    {
      to: CAMPAIGN_REPLY_TO,
      subject: `[Test] ${fillMergeTags(template.subject, SAMPLE_MERGE_VALUES, { html: false })}`,
      html,
      text: htmlToText(html),
      oneClickUnsubscribeUrl: `${env.NEXT_PUBLIC_SITE_URL}/unsubscribe`,
    },
  ]);
  if (!outcome?.ok) return failure({ [FORM_ERROR]: `The test email was not sent. ${outcome?.error ?? ""}`.trim() });
  return { ok: true };
}

// Campaigns --------------------------------------------------------------------------------------

/** Creates a campaign (then opens it), or saves the one named by the form's hidden `id`. */
export async function saveCampaign(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  const rawId = form.get("id");
  const parsed = parseInput(campaignSchema, campaignFormInput(form));
  if (!parsed.ok) return failure(parsed.errors);

  if (rawId === null || rawId === "") {
    const inserted = await supabase.from("email_campaigns").insert(parsed.data).select("id").single();
    if (inserted.error) return dbFailure(inserted.error);
    refresh();
    redirect(`/admin/campaigns/${(inserted.data as { id: string }).id}`);
  }

  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  const updated = await supabase.from("email_campaigns").update(parsed.data).eq("id", rawId).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh();
  return { ok: true };
}

/** Deletes a campaign and its record of who was emailed. Buyer notes stay. */
export async function deleteCampaign(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  const { error } = await supabase.from("email_campaigns").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

export type SendResult = { ok: true; sent: number; failed: number } | { ok: false; errors: Record<string, string> };

/**
 * Sends a campaign with the chosen template to every matching buyer who has an email address,
 * has not opted out and has not had this campaign yet. Each email is filled in for its buyer.
 * Then it records who got it, adds a dated note to each buyer (moving "Not contacted" buyers to
 * "Contacted"), and keeps a copy of the subject and HTML on the campaign.
 */
export async function sendCampaign(campaignId: unknown, templateId: unknown): Promise<SendResult> {
  const { supabase } = await requireAdmin();
  if (typeof campaignId !== "string" || !UUID_PATTERN.test(campaignId)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  if (typeof templateId !== "string" || !UUID_PATTERN.test(templateId)) return failure({ [FORM_ERROR]: "Choose a template." });
  if (!campaignSendingReady()) return failure({ [FORM_ERROR]: NOT_CONFIGURED_MESSAGE });

  const templateResult = await supabase.from("email_templates").select("id, name, subject, html").eq("id", templateId).maybeSingle();
  if (templateResult.error) return dbFailure(templateResult.error);
  if (!templateResult.data) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  const template = templateResult.data as Pick<TemplateRow, "id" | "name" | "subject" | "html">;

  // Take the campaign for this send, so a double tap or a second window cannot send it twice.
  const staleBefore = new Date(Date.now() - STUCK_SEND_MS).toISOString();
  const locked = await supabase
    .from("email_campaigns")
    .update({ status: "sending", sending_started_at: new Date().toISOString() })
    .eq("id", campaignId)
    .or(`status.neq.sending,sending_started_at.lt."${staleBefore}"`)
    .select(CAMPAIGN_COLUMNS);
  if (locked.error) return dbFailure(locked.error);
  const campaign = (locked.data?.[0] ?? null) as CampaignRow | null;
  if (!campaign) {
    const exists = await supabase.from("email_campaigns").select("id").eq("id", campaignId).maybeSingle();
    return failure({ [FORM_ERROR]: exists.data ? "This campaign is already being sent. Wait a minute and reload." : BAD_CAMPAIGN_MESSAGE });
  }
  const previousStatus = campaign.last_sent_at ? "sent" : "draft";

  try {
    const audience = await loadAudience(supabase, campaign);
    if (audience.ready.length === 0) {
      await supabase.from("email_campaigns").update({ status: previousStatus, sending_started_at: null }).eq("id", campaign.id);
      return failure({ [FORM_ERROR]: "No buyers to send to: every matching buyer has had it, opted out or has no email address." });
    }

    const siteUrl = env.NEXT_PUBLIC_SITE_URL;
    const emails: CampaignEmail[] = audience.ready.map((buyer) => {
      const values = mergeValuesFor(buyer, siteUrl);
      const html = addUtmTags(fillMergeTags(template.html, values, { html: true }), siteUrl, campaignTag(campaign.name));
      return {
        to: firstEmail(buyer.email) as string,
        subject: fillMergeTags(template.subject, values, { html: false }),
        html,
        text: htmlToText(html),
        oneClickUnsubscribeUrl: oneClickUnsubscribeUrl(siteUrl, buyer.unsubscribe_token),
      };
    });

    const outcomes = await sendCampaignEmails(emails);
    const now = new Date().toISOString();

    const recipients = audience.ready.map((buyer, index) => {
      const outcome = outcomes[index] ?? { ok: false as const, error: "Not sent" };
      return {
        campaign_id: campaign.id,
        buyer_id: buyer.id,
        email: emails[index].to,
        company: buyer.company,
        status: outcome.ok ? "sent" : "failed",
        error: outcome.ok ? "" : outcome.error.slice(0, 500),
        provider_id: outcome.ok ? outcome.id : "",
        sent_at: now,
      };
    });
    const saved = await supabase.from("email_campaign_recipients").upsert(recipients, { onConflict: "campaign_id,buyer_id" });
    if (saved.error) console.error("Could not record campaign recipients", saved.error);

    const sentBuyers = audience.ready.filter((_, index) => outcomes[index]?.ok);
    if (sentBuyers.length > 0) {
      const notes = sentBuyers.map((buyer) => ({
        buyer_id: buyer.id,
        body: `Emailed campaign "${campaign.name}" (template: ${template.name}).`,
        status: buyer.status === "not_contacted" ? "contacted" : null,
      }));
      const noted = await supabase.from("wholesale_buyer_notes").insert(notes);
      if (noted.error) console.error("Could not add campaign notes to buyers", noted.error);
    }

    const anySent = sentBuyers.length > 0;
    await supabase
      .from("email_campaigns")
      .update({
        status: anySent || campaign.last_sent_at ? "sent" : "draft",
        sending_started_at: null,
        ...(anySent ? { template_id: template.id, sent_subject: template.subject, sent_html: template.html, last_sent_at: now } : {}),
      })
      .eq("id", campaign.id);

    refresh();
    revalidatePath("/admin/buyers", "layout");
    return { ok: true, sent: sentBuyers.length, failed: recipients.length - sentBuyers.length };
  } catch (error) {
    await supabase.from("email_campaigns").update({ status: previousStatus, sending_started_at: null }).eq("id", campaign.id);
    console.error("Campaign send failed", error);
    return failure({ [FORM_ERROR]: "Sending stopped because of an error. Reload the page to see who got the email, then try again." });
  }
}

// One buyer ------------------------------------------------------------------------------------

const BAD_BUYER_MESSAGE = "This buyer could not be found. Reload the page and try again.";

/**
 * Sends a template to one buyer, filled in for them, from the buyer's page. Adds a dated note to the
 * buyer (moving "Not contacted" to "Contacted"). Refuses buyers who unsubscribed or have no email.
 */
export async function sendTemplateToBuyer(buyerId: unknown, templateId: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  if (typeof buyerId !== "string" || !UUID_PATTERN.test(buyerId)) return failure({ [FORM_ERROR]: BAD_BUYER_MESSAGE });
  if (typeof templateId !== "string" || !UUID_PATTERN.test(templateId)) return failure({ [FORM_ERROR]: "Choose a template." });
  if (!campaignSendingReady()) return failure({ [FORM_ERROR]: NOT_CONFIGURED_MESSAGE });

  const [buyerResult, templateResult] = await Promise.all([
    supabase.from("wholesale_buyers").select(AUDIENCE_COLUMNS).eq("id", buyerId).maybeSingle(),
    supabase.from("email_templates").select("id, name, subject, html").eq("id", templateId).maybeSingle(),
  ]);
  if (buyerResult.error) return dbFailure(buyerResult.error);
  if (templateResult.error) return dbFailure(templateResult.error);
  if (!buyerResult.data) return failure({ [FORM_ERROR]: BAD_BUYER_MESSAGE });
  if (!templateResult.data) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  const buyer = buyerResult.data as AudienceBuyer;
  const template = templateResult.data as Pick<TemplateRow, "id" | "name" | "subject" | "html">;

  if (buyer.email_opt_out) return failure({ [FORM_ERROR]: "This buyer unsubscribed from our emails, so nothing was sent." });
  const to = firstEmail(buyer.email);
  if (!to) return failure({ [FORM_ERROR]: "This buyer has no valid email address. Add one in the details below." });

  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const values = mergeValuesFor(buyer, siteUrl);
  const html = addUtmTags(fillMergeTags(template.html, values, { html: true }), siteUrl, campaignTag(template.name));
  const [outcome] = await sendCampaignEmails([
    {
      to,
      subject: fillMergeTags(template.subject, values, { html: false }),
      html,
      text: htmlToText(html),
      oneClickUnsubscribeUrl: oneClickUnsubscribeUrl(siteUrl, buyer.unsubscribe_token),
    },
  ]);
  if (!outcome?.ok) return failure({ [FORM_ERROR]: `The email was not sent. ${outcome?.error ?? ""}`.trim() });

  const noted = await supabase.from("wholesale_buyer_notes").insert({
    buyer_id: buyer.id,
    body: `Emailed template "${template.name}" to ${to}.`,
    status: buyer.status === "not_contacted" ? "contacted" : null,
  });
  if (noted.error) console.error("Could not add the email note to the buyer", noted.error);
  revalidatePath("/admin/buyers", "layout");
  return { ok: true };
}
