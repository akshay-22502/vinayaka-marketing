"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import {
  DEFAULT_VALID_DAYS,
  QUOTATION_COLUMNS,
  QUOTATION_ITEM_COLUMNS,
  addDays,
  itemErrorKey,
  parseQuotationForm,
  todayInIndia,
  type QuotationItemRow,
  type QuotationRow,
} from "@/lib/admin/quotations";
import { requireAdmin } from "@/lib/admin/require-admin";
import { portLabel } from "@/lib/admin/ports";
import { hitRateLimit, LIMITS, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { emailQuoteToMembers } from "@/lib/portal/quote-server";
import { campaignFrom } from "@/lib/campaigns/sender";
import { attachmentsNote, parseAttachments } from "@/lib/email/attachments";
import { loadAttachments, removeUploads } from "@/lib/email/attachments-server";
import { messageHtml } from "@/lib/email/inbox";
import { fromName, mailboxSendingReady, sendFromMailbox } from "@/lib/email/reply";

// Quote maker: quotations we send to buyers. Everything runs with the admin's own session, so row
// level security is the real permission check. The product's name and the grade's code are copied
// onto the quotation when it is saved, so a sent quotation keeps saying what it said.

const BAD_ID_MESSAGE = "This quotation could not be found. Reload the page and try again.";
const PRODUCT_GONE_MESSAGE = "This product no longer exists. Choose another one.";
const GRADE_GONE_MESSAGE = "This grade is not one of the product's grades. Choose it again.";
const PORT_GONE_MESSAGE = "This port no longer exists. Choose another one.";

function refresh(id?: string): void {
  revalidatePath("/admin/quotations");
  if (id) revalidatePath(`/admin/quotations/${id}`);
}

function postedId(form: FormData): string | null | undefined {
  const raw = form.get("id");
  if (raw === null || raw === "") return null;
  return typeof raw === "string" && UUID_PATTERN.test(raw) ? raw : undefined;
}

type ItemRow = {
  quotation_id: string;
  sort_order: number;
  product_id: string;
  product_name: string;
  spec_model_id: string | null;
  grade: string;
  specification: string;
  container_type: string | null;
  containers: number | null;
  sqm_per_container: number | null;
  quantity_sqm: number;
  price_per_sqm: number;
};

/**
 * Creates a quotation with its product lines (then opens it, ready to download), or saves the one
 * named by `id`. Saving replaces the lines: the new ones are written first and the old ones removed
 * after, so a failed save never leaves a quotation without its products.
 */
export async function saveQuotation(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("quotations", "edit");
  const id = postedId(form);
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseQuotationForm(form);
  if (!parsed.ok) return failure(parsed.errors);
  const { quote: input, items } = parsed;

  // Product names and grade codes are copied onto the lines.
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const products = await supabase.from("products").select("id, name").in("id", productIds);
  if (products.error) return dbFailure(products.error);
  const productNames = new Map(((products.data ?? []) as { id: string; name: string }[]).map((product) => [product.id, product.name]));

  const gradeIds = [...new Set(items.map((item) => item.spec_model_id).filter((value): value is string => value !== null))];
  const grades = new Map<string, { code: string; product_id: string }>();
  if (gradeIds.length > 0) {
    const models = await supabase.from("spec_models").select("id, code, product_id").in("id", gradeIds);
    if (models.error) return dbFailure(models.error);
    for (const model of (models.data ?? []) as { id: string; code: string; product_id: string }[]) grades.set(model.id, model);
  }

  const lineErrors: Record<string, string> = {};
  items.forEach((item, index) => {
    if (!productNames.has(item.product_id)) lineErrors[itemErrorKey(index, "product_id")] = PRODUCT_GONE_MESSAGE;
    const grade = item.spec_model_id ? grades.get(item.spec_model_id) : null;
    if (item.spec_model_id && (!grade || grade.product_id !== item.product_id)) lineErrors[itemErrorKey(index, "spec_model_id")] = GRADE_GONE_MESSAGE;
  });
  if (Object.keys(lineErrors).length > 0) return failure(lineErrors);

  // The ports' names are copied too, as "Mundra, India".
  const portIds = [input.port_of_loading_id, input.port_of_discharge_id].filter((value): value is string => value !== null);
  const portNames = new Map<string, string>();
  if (portIds.length > 0) {
    const ports = await supabase.from("ports").select("id, name, country").in("id", portIds);
    if (ports.error) return dbFailure(ports.error);
    for (const port of (ports.data ?? []) as { id: string; name: string; country: string }[]) portNames.set(port.id, portLabel(port));
  }
  if (input.port_of_loading_id && !portNames.has(input.port_of_loading_id)) return failure({ port_of_loading_id: PORT_GONE_MESSAGE });
  if (input.port_of_discharge_id && !portNames.has(input.port_of_discharge_id)) return failure({ port_of_discharge_id: PORT_GONE_MESSAGE });

  const row = {
    ...input,
    port_of_loading: input.port_of_loading_id ? (portNames.get(input.port_of_loading_id) ?? "") : "",
    port_of_discharge: input.port_of_discharge_id ? (portNames.get(input.port_of_discharge_id) ?? "") : "",
  };
  const lines = (quotationId: string): ItemRow[] =>
    items.map((item, index) => ({
      quotation_id: quotationId,
      sort_order: index,
      product_id: item.product_id,
      product_name: productNames.get(item.product_id) ?? "",
      spec_model_id: item.spec_model_id,
      grade: item.spec_model_id ? (grades.get(item.spec_model_id)?.code ?? "") : "",
      specification: item.specification,
      container_type: item.container_type,
      containers: item.containers,
      sqm_per_container: item.sqm_per_container,
      quantity_sqm: item.quantity_sqm,
      price_per_sqm: item.price_per_sqm,
    }));

  if (id === null) {
    const inserted = await supabase.from("sales_quotations").insert(row).select("id").single();
    if (inserted.error) return dbFailure(inserted.error);
    const newId = (inserted.data as { id: string }).id;
    const added = await supabase.from("sales_quotation_items").insert(lines(newId));
    if (added.error) {
      // Leave no quotation without its products behind.
      await supabase.from("sales_quotations").delete().eq("id", newId);
      return dbFailure(added.error);
    }
    refresh();
    redirect(`/admin/quotations/${newId}?saved=1`);
  }

  const before = await supabase.from("sales_quotation_items").select("id").eq("quotation_id", id);
  if (before.error) return dbFailure(before.error);
  const updated = await supabase.from("sales_quotations").update(row).eq("id", id).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  const added = await supabase.from("sales_quotation_items").insert(lines(id));
  if (added.error) return dbFailure(added.error);
  const oldIds = ((before.data ?? []) as { id: string }[]).map((item) => item.id);
  if (oldIds.length > 0) {
    const removed = await supabase.from("sales_quotation_items").delete().in("id", oldIds);
    if (removed.error) return dbFailure(removed.error);
  }
  refresh(id);
  return { ok: true };
}

export async function deleteQuotation(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("quotations", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const { error } = await supabase.from("sales_quotations").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

/**
 * A new draft quotation with everything copied from this one except its number, dates and status:
 * for quoting the same buyer again, or another buyer the same product. Opens the copy. Used as a
 * form action, so a failure is an error page rather than a message.
 */
export async function duplicateQuotation(id: string): Promise<void> {
  const { supabase } = await requireAdmin("quotations", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) throw new Error(BAD_ID_MESSAGE);
  const found = await supabase.from("sales_quotations").select(QUOTATION_COLUMNS).eq("id", id).maybeSingle();
  if (found.error) throw new Error(`Could not load the quotation: ${found.error.message}`);
  if (!found.data) throw new Error(NOT_FOUND_MESSAGE);
  const { quote_number: number, ...source } = found.data as unknown as QuotationRow;
  const copy: Partial<QuotationRow> = { ...source };
  delete copy.id;
  delete copy.created_at;
  delete copy.updated_at;
  const today = todayInIndia();
  const inserted = await supabase
    .from("sales_quotations")
    .insert({
      ...copy,
      status: "draft",
      quote_date: today,
      valid_until: addDays(today, DEFAULT_VALID_DAYS),
      notes: [`Copied from ${number}.`, source.notes].filter(Boolean).join("\n"),
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`Could not copy the quotation: ${inserted.error.message}`);
  const newId = (inserted.data as { id: string }).id;
  const sourceItems = await supabase.from("sales_quotation_items").select(QUOTATION_ITEM_COLUMNS).eq("quotation_id", id).order("sort_order");
  if (sourceItems.error) throw new Error(`Could not load the quotation's products: ${sourceItems.error.message}`);
  const copies = ((sourceItems.data ?? []) as unknown as QuotationItemRow[]).map((item) => {
    const lineCopy: Partial<QuotationItemRow> = { ...item, quotation_id: newId };
    delete lineCopy.id;
    return lineCopy;
  });
  if (copies.length > 0) {
    const added = await supabase.from("sales_quotation_items").insert(copies);
    if (added.error) {
      await supabase.from("sales_quotations").delete().eq("id", newId);
      throw new Error(`Could not copy the quotation's products: ${added.error.message}`);
    }
  }
  refresh();
  redirect(`/admin/quotations/${newId}`);
}

/**
 * Shows the quotation in the buyer's portal and emails the buyer's portal members a link: marks it
 * Sent (clearing an earlier answer, so the buyer can answer the new version) and notes when. Used as
 * a form action (bound to the id); the page then says how many people were emailed.
 */
export async function sendQuotationToPortal(id: string): Promise<void> {
  const { supabase } = await requireAdmin("quotations", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) throw new Error(BAD_ID_MESSAGE);
  const updated = await supabase
    .from("sales_quotations")
    .update({ status: "sent", sent_at: new Date().toISOString(), buyer_response: null, buyer_response_at: null, buyer_response_by: "", buyer_comment: "" })
    .eq("id", id)
    .not("buyer_id", "is", null)
    .select("id, quote_number, company, buyer_id");
  if (updated.error) throw new Error(`Could not send the quotation: ${updated.error.message}`);
  const row = updated.data?.[0] as { id: string; quote_number: string; company: string; buyer_id: string } | undefined;
  if (!row) redirect(`/admin/quotations/${id}?portal=no-buyer`);
  const emailed = await emailQuoteToMembers(row.buyer_id, row);
  revalidatePath(`/admin/quotations/${id}`);
  revalidatePath("/admin/quotations");
  redirect(`/admin/quotations/${id}?portal=sent&emailed=${emailed}`);
}

const SEND_EMAIL_PATTERN = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;
const MAX_SUBJECT = 200;
const MAX_MESSAGE = 20_000;
const MAX_CC = 5;

/**
 * Sends a quotation by email to any address, from the info@ mailbox, with its PDF (and any other
 * attachments). A copy goes into Sent. When the quotation is linked to a buyer, the buyer's page
 * gets a note. The quotation's status is left as it is.
 */
export async function sendQuotationEmail(
  quotationId: unknown,
  toValue: unknown,
  ccValue: unknown,
  subjectValue: unknown,
  bodyValue: unknown,
  attachmentsValue: unknown,
): Promise<ActionResult> {
  const { supabase, userId } = await requireAdmin("quotations", "edit");
  if (typeof quotationId !== "string" || !UUID_PATTERN.test(quotationId)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const to = typeof toValue === "string" ? toValue.trim() : "";
  const cc = (typeof ccValue === "string" ? ccValue : "")
    .split(/[,;\s]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  const subject = typeof subjectValue === "string" ? subjectValue.replace(/\s+/g, " ").trim() : "";
  const body = typeof bodyValue === "string" ? bodyValue.trim() : "";

  const errors: Record<string, string> = {};
  if (!SEND_EMAIL_PATTERN.test(to)) errors.to = "Enter one valid email address.";
  if (cc.length > MAX_CC) errors.cc = `Copy at most ${MAX_CC} addresses.`;
  else if (cc.some((entry) => !SEND_EMAIL_PATTERN.test(entry))) errors.cc = "One of these is not a valid email address.";
  if (!subject) errors.subject = "Write a subject.";
  else if (subject.length > MAX_SUBJECT) errors.subject = `Keep the subject under ${MAX_SUBJECT} characters.`;
  if (!body) errors.body = "Write your message.";
  else if (body.length > MAX_MESSAGE) errors.body = `Keep the message under ${MAX_MESSAGE.toLocaleString("en-IN")} characters.`;
  const parsed = parseAttachments(attachmentsValue);
  if (!parsed.ok) errors.attachments = parsed.error;
  else if (!parsed.refs.length) errors.attachments = "Attach the quotation (or another file) before sending.";
  if (Object.keys(errors).length || !parsed.ok) return failure(errors);
  if (!mailboxSendingReady()) return failure({ [FORM_ERROR]: "Email sending is not set up yet: add SMTP_PASSWORD on Vercel, redeploy, then send again." });
  if (!(await hitRateLimit(`buyer-email:${userId}`, LIMITS.buyerEmailsPerUser))) return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });

  const found = await supabase.from("sales_quotations").select("id, quote_number, buyer_id").eq("id", quotationId).maybeSingle();
  if (found.error) return dbFailure(found.error);
  if (!found.data) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });

  const loaded = await loadAttachments(supabase, parsed.refs);
  if (!loaded.ok) return failure({ attachments: loaded.error });

  try {
    await sendFromMailbox({
      to,
      cc,
      subject,
      text: `${body}\n`,
      html: messageHtml(body),
      fromName: fromName(campaignFrom()),
      attachments: loaded.files,
    });
  } catch (error) {
    console.error("Could not send the quotation email", error);
    return failure({ [FORM_ERROR]: "The email was not sent. The mail server refused it or could not be reached. Please try again." });
  }

  const buyerId = found.data.buyer_id as string | null;
  if (buyerId) {
    const noted = await supabase.from("wholesale_buyer_notes").insert({
      buyer_id: buyerId,
      body: `Emailed quotation ${found.data.quote_number as string} to ${[to, ...cc].join(", ")}: "${subject}".${attachmentsNote(loaded.files.map((file) => file.filename))}`,
    });
    if (noted.error) console.error("Could not add the email note to the buyer", noted.error);
    revalidatePath("/admin/buyers", "layout");
  }
  await removeUploads(supabase, parsed.refs);
  revalidatePath("/admin/inbox", "layout");
  return { ok: true };
}
