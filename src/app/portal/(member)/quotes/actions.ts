"use server";

import { revalidatePath } from "next/cache";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { todayInIndia } from "@/lib/admin/quotations";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";
import { notePortalChange } from "@/lib/portal/notes";
import { loadPortalQuote, notifyQuoteAnswer } from "@/lib/portal/quote-server";
import { canAnswerQuote, quoteAnswerSchema } from "@/lib/portal/quotes";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";
import { getServiceClient } from "@/lib/supabase/service";

/**
 * Accepts a quotation, or asks for changes with a comment (form fields: id, answer, comment). Only
 * an Owner or Buyer, only for their own company's sent quotation that has not expired.
 */
export async function answerQuote(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { current, email } = await requirePortal();
  if (!portalCan(current.role, "act_on_quotes")) return failure({ [FORM_ERROR]: "Your role can view quotations but not answer them. Ask an Owner or Buyer in your team." });
  const id = String(form.get("id") ?? "");
  if (!UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: "This quotation could not be found." });
  const parsed = parseForm(quoteAnswerSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  const found = await loadPortalQuote(current.buyer_id, id);
  if (!found) return failure({ [FORM_ERROR]: "This quotation could not be found." });
  if (!canAnswerQuote(found.quote, todayInIndia())) return failure({ [FORM_ERROR]: "This quotation can no longer be answered. Ask us for a new one." });

  const accepted = parsed.data.answer === "accept";
  // Only a quotation still "sent" changes, so two answers at once cannot both win.
  const { data, error } = await getServiceClient()
    .from("sales_quotations")
    .update({
      status: accepted ? "accepted" : "sent",
      buyer_response: accepted ? "accepted" : "changes_requested",
      buyer_response_at: new Date().toISOString(),
      buyer_response_by: email,
      buyer_comment: parsed.data.comment,
    })
    .eq("id", id)
    .eq("buyer_id", current.buyer_id)
    .eq("status", "sent")
    .select("id");
  if (error) {
    console.error("Could not save the quotation answer", error);
    return failure({ [FORM_ERROR]: "Could not save your answer. Please try again." });
  }
  if (!data || data.length === 0) return failure({ [FORM_ERROR]: "This quotation was answered or changed meanwhile. Reload the page." });

  const what = accepted ? "accepted" : "asked for changes to";
  await notePortalChange(current.buyer_id, email, `${what} quotation ${found.quote.quote_number}${parsed.data.comment ? `: ${parsed.data.comment}` : "."}`);
  await notifyQuoteAnswer({
    country: current.country,
    company: current.company,
    quoteNumber: found.quote.quote_number,
    quoteId: id,
    by: email,
    accepted,
    comment: parsed.data.comment,
  });
  revalidatePath(`/portal/quotes/${id}`);
  revalidatePath("/portal/quotes");
  return { ok: true };
}
