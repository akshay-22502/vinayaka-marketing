"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import {
  AUDIENCE_COLUMNS,
  CAMPAIGN_REPLY_TO,
  DAILY_LIMIT_MESSAGE,
  MAX_CC,
  SAMPLE_MERGE_VALUES,
  campaignFormInput,
  campaignSchema,
  fillMergeTags,
  RECIPIENT_PEOPLE_COLUMNS,
  ccRecipients,
  emailRecipients,
  firstEmail,
  type EmailRecipient,
  type RecipientPerson,
  htmlToText,
  mergeValuesFor,
  oneClickUnsubscribeUrl,
  templateSchema,
  type AudienceBuyer,
} from "@/lib/admin/campaigns";
import { dbFailure } from "@/lib/admin/crud";
import { hitRateLimit, LIMITS, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm, parseInput } from "@/lib/admin/schemas";
import { CAMPAIGN_COLUMNS, loadAudience, type CampaignRow, type TemplateRow } from "@/lib/campaigns/audience";
import { claimDailyEmails, claimDailySupplierEmails, finishDailyEmails } from "@/lib/campaigns/daily-limit";
import { addOpenPixel, openPixelUrl, trackClicks } from "@/lib/campaigns/open-tracking";
import { addUtmTags, campaignTag } from "@/lib/campaigns/tracking";
import { NOT_CONFIGURED_MESSAGE, campaignFrom, campaignSendingReady, sendCampaignEmails, type CampaignEmail } from "@/lib/campaigns/sender";
import { attachmentsNote, parseAttachments } from "@/lib/email/attachments";
import { loadAttachments, removeUploads } from "@/lib/email/attachments-server";
import { messageHtml } from "@/lib/email/inbox";
import { fromName, mailboxSendingReady, sendFromMailbox } from "@/lib/email/reply";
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
  const { supabase } = await requireAdmin("campaigns", "edit");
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
  const { supabase } = await requireAdmin("campaigns", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  const { error } = await supabase.from("email_templates").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

/** Sends one copy of a template, filled with example values, to our own inbox. */
export async function sendTestEmail(templateId: unknown): Promise<ActionResult> {
  const { supabase, userId } = await requireAdmin("campaigns", "edit");
  if (typeof templateId !== "string" || !UUID_PATTERN.test(templateId)) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  if (!campaignSendingReady()) return failure({ [FORM_ERROR]: NOT_CONFIGURED_MESSAGE });
  if (!(await hitRateLimit(`test-email:${userId}`, LIMITS.testEmailsPerUser))) return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });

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
  const { supabase } = await requireAdmin("campaigns", "edit");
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
  const { supabase } = await requireAdmin("campaigns", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  const { error } = await supabase.from("email_campaigns").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

export type SendResult = { ok: true; sent: number; failed: number; skipped: number } | { ok: false; errors: Record<string, string> };

/**
 * Sends a campaign with the chosen template to every matching buyer who has an email address,
 * has not opted out, has not had this campaign yet and has not had any email from us in the last
 * 24 hours (claimed in the database first, so a second send cannot reach them twice in a day).
 * Each email is filled in for its buyer, and carries an open image and tracked links.
 * Then it records who got it (the buyers' Campaign log) and keeps a copy of the subject and HTML on
 * the campaign. The company status of a buyer is never changed by a campaign.
 */
export async function sendCampaign(campaignId: unknown, templateId: unknown): Promise<SendResult> {
  const { supabase, userId } = await requireAdmin("campaigns", "edit");
  if (typeof campaignId !== "string" || !UUID_PATTERN.test(campaignId)) return failure({ [FORM_ERROR]: BAD_CAMPAIGN_MESSAGE });
  if (typeof templateId !== "string" || !UUID_PATTERN.test(templateId)) return failure({ [FORM_ERROR]: "Choose a template." });
  if (!campaignSendingReady()) return failure({ [FORM_ERROR]: NOT_CONFIGURED_MESSAGE });
  if (!(await hitRateLimit(`campaign-send:${userId}`, LIMITS.campaignSendsPerUser))) return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });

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
    const forSuppliers = campaign.audience === "suppliers";
    const who = forSuppliers ? "suppliers" : "buyers";
    // One email a day: claim the buyers (or suppliers) in the database; anyone emailed in the last
    // 24 hours (perhaps by a send that started a moment ago) is left out.
    const claims = forSuppliers
      ? await claimDailySupplierEmails(
          audience.ready.map((supplier) => ({ supplierId: supplier.id, email: firstEmail(supplier.email) as string })),
          `Campaign: ${campaign.name}`,
        )
      : await claimDailyEmails(
          audience.ready.map((buyer) => ({ buyerId: buyer.id, email: firstEmail(buyer.email) as string })),
          `Campaign: ${campaign.name}`,
        );
    const ready = audience.ready.filter((buyer) => claims.has(buyer.id));
    const skipped = audience.ready.length - ready.length;
    if (ready.length === 0) {
      await supabase.from("email_campaigns").update({ status: previousStatus, sending_started_at: null }).eq("id", campaign.id);
      return failure({
        [FORM_ERROR]:
          audience.ready.length > 0
            ? `No ${who} to send to: every match already had an email from us in the last 24 hours. Try again tomorrow.`
            : `No ${who} to send to: every match has had it, opted out or has no email address.`,
      });
    }

    const siteUrl = env.NEXT_PUBLIC_SITE_URL;
    // Each email gets its own tracking token: an invisible image counts the open, and links to our
    // site go through the click counter. The plain-text version keeps the direct links.
    const tokens = ready.map(() => crypto.randomUUID());
    const emails: CampaignEmail[] = ready.map((buyer, index) => {
      const values = mergeValuesFor(buyer, siteUrl, campaign.audience);
      const tagged = addUtmTags(fillMergeTags(template.html, values, { html: true }), siteUrl, campaignTag(campaign.name));
      const html = addOpenPixel(trackClicks(tagged, siteUrl, tokens[index]), openPixelUrl(siteUrl, tokens[index]));
      return {
        to: firstEmail(buyer.email) as string,
        subject: fillMergeTags(template.subject, values, { html: false }),
        html,
        text: htmlToText(tagged),
        oneClickUnsubscribeUrl: oneClickUnsubscribeUrl(siteUrl, buyer.unsubscribe_token),
      };
    });

    const outcomes = await sendCampaignEmails(emails);
    const now = new Date().toISOString();
    await finishDailyEmails(
      ready.filter((_, index) => outcomes[index]?.ok).map((buyer) => claims.get(buyer.id) as string),
      ready.filter((_, index) => !outcomes[index]?.ok).map((buyer) => claims.get(buyer.id) as string),
    );

    const recipients = ready.map((buyer, index) => {
      const outcome = outcomes[index] ?? { ok: false as const, error: "Not sent" };
      return {
        campaign_id: campaign.id,
        ...(forSuppliers ? { supplier_id: buyer.id } : { buyer_id: buyer.id }),
        email: emails[index].to,
        company: buyer.company,
        status: outcome.ok ? "sent" : "failed",
        error: outcome.ok ? "" : outcome.error.slice(0, 500),
        provider_id: outcome.ok ? outcome.id : "",
        sent_at: now,
        tracking_token: tokens[index],
        tracked: true,
      };
    });
    const saved = await supabase
      .from("email_campaign_recipients")
      .upsert(recipients, { onConflict: forSuppliers ? "campaign_id,supplier_id" : "campaign_id,buyer_id" });
    if (saved.error) console.error("Could not record campaign recipients", saved.error);

    const sentBuyers = ready.filter((_, index) => outcomes[index]?.ok);
    // Nothing more to write for buyers: each sent row above is their Campaign log entry (a database
    // trigger updates their campaign status). The company status and notes are not touched.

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
    revalidatePath(forSuppliers ? "/admin/suppliers" : "/admin/buyers", "layout");
    return { ok: true, sent: sentBuyers.length, failed: recipients.length - sentBuyers.length, skipped };
  } catch (error) {
    await supabase.from("email_campaigns").update({ status: previousStatus, sending_started_at: null }).eq("id", campaign.id);
    console.error("Campaign send failed", error);
    return failure({ [FORM_ERROR]: "Sending stopped because of an error. Reload the page to see who got the email, then try again." });
  }
}

// One buyer ------------------------------------------------------------------------------------

const BAD_BUYER_MESSAGE = "This buyer could not be found. Reload the page and try again.";

/**
 * Sends a template to one buyer, filled in for them, from the buyer's page. Adds it to the buyer's
 * Email log as Sent. Refuses buyers who unsubscribed, have no email, or
 * had an email from us in the last 24 hours.
 */
/** Sends one template to a buyer: to the company email ("company") or to one of its people (their id). */
const BAD_CC_MESSAGE = "Choose who gets a copy again.";
const CC_GONE_MESSAGE = "Someone you chose for a copy (CC) is no longer on this buyer, has no email, or has the same address as another. Reload the page and choose again.";

/** The CC keys sent by the page: an array of "company" or person ids, or null when malformed. */
function parseCcInput(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_CC + 1) return null;
  const keys: string[] = [];
  for (const key of value) {
    if (key !== "company" && (typeof key !== "string" || !UUID_PATTERN.test(key))) return null;
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

function recipientNote(recipient: EmailRecipient): string {
  return recipient.key === "company" ? recipient.email : `${recipient.contactPerson} (${recipient.email})`;
}

function ccNote(cc: readonly EmailRecipient[]): string {
  return cc.length ? `, copy (CC) to ${cc.map(recipientNote).join(", ")}` : "";
}

export async function sendTemplateToBuyer(
  buyerId: unknown,
  templateId: unknown,
  recipientKey: unknown = "company",
  attachmentsValue?: unknown,
  ccKeysValue?: unknown,
): Promise<ActionResult> {
  const { supabase, userId } = await requireAdmin("campaigns", "edit");
  const ccKeys = parseCcInput(ccKeysValue);
  if (!ccKeys) return failure({ [FORM_ERROR]: BAD_CC_MESSAGE });
  if (typeof buyerId !== "string" || !UUID_PATTERN.test(buyerId)) return failure({ [FORM_ERROR]: BAD_BUYER_MESSAGE });
  if (typeof templateId !== "string" || !UUID_PATTERN.test(templateId)) return failure({ [FORM_ERROR]: "Choose a template." });
  if (recipientKey !== "company" && (typeof recipientKey !== "string" || !UUID_PATTERN.test(recipientKey))) {
    return failure({ [FORM_ERROR]: "Choose who gets the email." });
  }
  const parsedAttachments = parseAttachments(attachmentsValue);
  if (!parsedAttachments.ok) return failure({ [FORM_ERROR]: parsedAttachments.error });
  if (!campaignSendingReady()) return failure({ [FORM_ERROR]: NOT_CONFIGURED_MESSAGE });
  if (!(await hitRateLimit(`buyer-email:${userId}`, LIMITS.buyerEmailsPerUser))) return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });

  const [buyerResult, templateResult, peopleResult] = await Promise.all([
    supabase.from("wholesale_buyers").select(AUDIENCE_COLUMNS).eq("id", buyerId).maybeSingle(),
    supabase.from("email_templates").select("id, name, subject, html").eq("id", templateId).maybeSingle(),
    supabase.from("people").select(RECIPIENT_PEOPLE_COLUMNS).eq("buyer_id", buyerId),
  ]);
  if (buyerResult.error) return dbFailure(buyerResult.error);
  if (templateResult.error) return dbFailure(templateResult.error);
  if (peopleResult.error) return dbFailure(peopleResult.error);
  if (!buyerResult.data) return failure({ [FORM_ERROR]: BAD_BUYER_MESSAGE });
  if (!templateResult.data) return failure({ [FORM_ERROR]: BAD_TEMPLATE_MESSAGE });
  const buyer = buyerResult.data as AudienceBuyer;
  const template = templateResult.data as Pick<TemplateRow, "id" | "name" | "subject" | "html">;

  if (buyer.email_opt_out) return failure({ [FORM_ERROR]: "This buyer unsubscribed from our emails, so nothing was sent." });
  const everyone = emailRecipients(buyer, (peopleResult.data ?? []) as RecipientPerson[]);
  const recipient = everyone.find((entry) => entry.key === recipientKey);
  if (!recipient) {
    return failure({
      [FORM_ERROR]: recipientKey === "company" ? "This buyer has no valid email address. Add one in the details below." : "That person has no valid email address.",
    });
  }
  const to = recipient.email;
  const cc = ccRecipients(everyone, recipient.key, ccKeys);
  if (cc.length !== ccKeys.filter((key) => key !== recipient.key).length) return failure({ [FORM_ERROR]: CC_GONE_MESSAGE });

  const loaded = await loadAttachments(supabase, parsedAttachments.refs);
  if (!loaded.ok) return failure({ [FORM_ERROR]: loaded.error });

  let claimId: string | undefined;
  try {
    claimId = (await claimDailyEmails([{ buyerId: buyer.id, email: to }], `Template: ${template.name}`)).get(buyer.id);
  } catch (error) {
    console.error("Could not check the one-email-a-day limit", error);
    return failure({ [FORM_ERROR]: "We could not check today's emails to this buyer, so nothing was sent. Please try again." });
  }
  if (!claimId) return failure({ [FORM_ERROR]: DAILY_LIMIT_MESSAGE });

  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const values = mergeValuesFor({ ...buyer, contact_person: recipient.contactPerson }, siteUrl);
  const html = addUtmTags(fillMergeTags(template.html, values, { html: true }), siteUrl, campaignTag(template.name));
  const [outcome] = await sendCampaignEmails([
    {
      to,
      cc: cc.map((entry) => entry.email),
      subject: fillMergeTags(template.subject, values, { html: false }),
      html,
      text: htmlToText(html),
      oneClickUnsubscribeUrl: oneClickUnsubscribeUrl(siteUrl, buyer.unsubscribe_token),
      attachments: loaded.files,
    },
  ]);
  await finishDailyEmails(outcome?.ok ? [claimId] : [], outcome?.ok ? [] : [claimId]);
  if (!outcome?.ok) return failure({ [FORM_ERROR]: `The email was not sent. ${outcome?.error ?? ""}`.trim() });

  const logged = await supabase.from("wholesale_buyer_logs").insert({
    buyer_id: buyer.id,
    kind: "email",
    status: "sent",
    body: `Template "${template.name}" to ${recipientNote(recipient)}${ccNote(cc)}.${attachmentsNote(loaded.files.map((file) => file.filename))}`,
  });
  if (logged.error) console.error("Could not add the email to the buyer's email log", logged.error);
  await removeUploads(supabase, parsedAttachments.refs);
  revalidatePath("/admin/buyers", "layout");
  return { ok: true };
}

const MAX_OWN_SUBJECT = 200;
const MAX_OWN_BODY = 20_000;

/**
 * An email written on the buyer's page (not a template), from the info@ mailbox, with any
 * attachments, such as a quotation PDF. A copy goes into the mailbox's Sent folder, so it also shows
 * in Admin > Inbox > Sent. Being a personal email (often the answer to their request), it is not
 * held back by the one-template-email-a-day limit.
 */
export async function sendOwnEmailToBuyer(
  buyerId: unknown,
  recipientKey: unknown,
  subjectValue: unknown,
  bodyValue: unknown,
  attachmentsValue?: unknown,
  ccKeysValue?: unknown,
): Promise<ActionResult> {
  const { supabase, userId } = await requireAdmin("campaigns", "edit");
  const ccKeys = parseCcInput(ccKeysValue);
  if (!ccKeys) return failure({ [FORM_ERROR]: BAD_CC_MESSAGE });
  if (typeof buyerId !== "string" || !UUID_PATTERN.test(buyerId)) return failure({ [FORM_ERROR]: BAD_BUYER_MESSAGE });
  if (recipientKey !== "company" && (typeof recipientKey !== "string" || !UUID_PATTERN.test(recipientKey))) {
    return failure({ [FORM_ERROR]: "Choose who gets the email." });
  }
  const subject = typeof subjectValue === "string" ? subjectValue.replace(/\s+/g, " ").trim() : "";
  const body = typeof bodyValue === "string" ? bodyValue.trim() : "";
  const errors: Record<string, string> = {};
  if (!subject) errors.subject = "Write a subject.";
  else if (subject.length > MAX_OWN_SUBJECT) errors.subject = `Keep the subject under ${MAX_OWN_SUBJECT} characters.`;
  if (!body) errors.body = "Write your message.";
  else if (body.length > MAX_OWN_BODY) errors.body = `Keep the message under ${MAX_OWN_BODY.toLocaleString("en-IN")} characters.`;
  const parsedAttachments = parseAttachments(attachmentsValue);
  if (!parsedAttachments.ok) errors.attachments = parsedAttachments.error;
  if (Object.keys(errors).length || !parsedAttachments.ok) return failure(errors);
  if (!mailboxSendingReady()) return failure({ [FORM_ERROR]: NOT_CONFIGURED_MESSAGE });
  if (!(await hitRateLimit(`buyer-email:${userId}`, LIMITS.buyerEmailsPerUser))) return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });

  const [buyerResult, peopleResult] = await Promise.all([
    supabase.from("wholesale_buyers").select(AUDIENCE_COLUMNS).eq("id", buyerId).maybeSingle(),
    supabase.from("people").select(RECIPIENT_PEOPLE_COLUMNS).eq("buyer_id", buyerId),
  ]);
  if (buyerResult.error) return dbFailure(buyerResult.error);
  if (peopleResult.error) return dbFailure(peopleResult.error);
  if (!buyerResult.data) return failure({ [FORM_ERROR]: BAD_BUYER_MESSAGE });
  const buyer = buyerResult.data as AudienceBuyer;
  if (buyer.email_opt_out) return failure({ [FORM_ERROR]: "This buyer unsubscribed from our emails, so nothing was sent." });
  const everyone = emailRecipients(buyer, (peopleResult.data ?? []) as RecipientPerson[]);
  const recipient = everyone.find((entry) => entry.key === recipientKey);
  if (!recipient) return failure({ [FORM_ERROR]: "That address is no longer on this buyer. Reload the page and choose again." });
  const cc = ccRecipients(everyone, recipient.key, ccKeys);
  if (cc.length !== ccKeys.filter((key) => key !== recipient.key).length) return failure({ [FORM_ERROR]: CC_GONE_MESSAGE });

  const loaded = await loadAttachments(supabase, parsedAttachments.refs);
  if (!loaded.ok) return failure({ attachments: loaded.error });

  try {
    await sendFromMailbox({
      to: recipient.email,
      cc: cc.map((entry) => entry.email),
      subject,
      text: `${body}\n`,
      html: messageHtml(body),
      fromName: fromName(campaignFrom()),
      attachments: loaded.files,
    });
  } catch (error) {
    console.error("Could not send the email to the buyer", error);
    return failure({ [FORM_ERROR]: "The email was not sent. The mail server refused it or could not be reached. Please try again." });
  }

  const logged = await supabase.from("wholesale_buyer_logs").insert({
    buyer_id: buyer.id,
    kind: "email",
    status: "sent",
    body: `"${subject}" to ${recipientNote(recipient)}${ccNote(cc)}.${attachmentsNote(loaded.files.map((file) => file.filename))}`.slice(0, 5000),
  });
  if (logged.error) console.error("Could not add the email to the buyer's email log", logged.error);
  await removeUploads(supabase, parsedAttachments.refs);
  revalidatePath("/admin/buyers", "layout");
  revalidatePath("/admin/inbox", "layout");
  return { ok: true };
}
