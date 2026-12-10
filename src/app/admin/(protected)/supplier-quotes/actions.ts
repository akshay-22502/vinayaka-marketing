"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";
import {
  comparisonSchema,
  purchaseLineFromQuote,
  startPurchaseSchema,
  supplierQuoteSchema,
  type QuoteForSums,
} from "@/lib/admin/supplier-quotes";

// Supplier quotes: comparisons, the quotes in them, and starting a purchase from an accepted quote.
// Everything runs with the admin's own session, so row level security is the real permission
// check. Only admin pages are refreshed: the public site shows nothing from these tables.

const BAD_ID_MESSAGE = "This item could not be found. Reload the page and try again.";
const NO_ROLL_SIZE_MESSAGE = "Add the roll width and length to this quote first: a purchase is counted in rolls.";
const ALREADY_STARTED_MESSAGE = "A purchase was already started from this quote.";

function refresh(comparisonId?: string): void {
  revalidatePath("/admin/supplier-quotes");
  if (comparisonId) revalidatePath(`/admin/supplier-quotes/${comparisonId}`, "layout");
  // A supplier's page lists its quotes.
  revalidatePath("/admin/suppliers", "layout");
}

/** The row id posted by an edit form (hidden field): null for a new row, undefined when it is not an id. */
function postedId(form: FormData): string | null | undefined {
  const raw = form.get("id");
  if (raw === null || raw === "") return null;
  return typeof raw === "string" && UUID_PATTERN.test(raw) ? raw : undefined;
}

/** Creates a comparison (then opens it) or saves the one named by `id`. */
export async function saveComparison(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("supplier_quotes", "edit");
  const id = postedId(form);
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(comparisonSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  if (id === null) {
    const inserted = await supabase.from("quote_comparisons").insert(parsed.data).select("id").single();
    if (inserted.error) return dbFailure(inserted.error);
    const newId = (inserted.data as { id: string }).id;
    refresh();
    redirect(`/admin/supplier-quotes/${newId}`);
  }

  const updated = await supabase.from("quote_comparisons").update(parsed.data).eq("id", id).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh(id);
  return { ok: true };
}

/** Deletes a comparison with its quotes. Purchases started from them stay. */
export async function deleteComparison(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("supplier_quotes", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const { error } = await supabase.from("quote_comparisons").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

/**
 * Adds a quote to a comparison (then goes back to the comparison), or saves the one named by `id`.
 * A quote stays in the comparison it was added to.
 */
export async function saveSupplierQuote(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("supplier_quotes", "edit");
  const id = postedId(form);
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(supplierQuoteSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const { comparison_id: comparisonId, ...row } = parsed.data;

  if (id === null) {
    const inserted = await supabase.from("supplier_quotes").insert({ comparison_id: comparisonId, ...row }).select("id");
    if (inserted.error) return dbFailure(inserted.error);
    refresh(comparisonId);
    redirect(`/admin/supplier-quotes/${comparisonId}#compare`);
  }

  const updated = await supabase.from("supplier_quotes").update(row).eq("id", id).eq("comparison_id", comparisonId).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh(comparisonId);
  return { ok: true };
}

export async function deleteSupplierQuote(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("supplier_quotes", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const deleted = await supabase.from("supplier_quotes").delete().eq("id", id).select("comparison_id");
  if (deleted.error) return dbFailure(deleted.error);
  const comparisonId = (deleted.data?.[0] as { comparison_id?: string } | undefined)?.comparison_id;
  refresh(comparisonId);
  return { ok: true };
}

type QuoteForPurchase = QuoteForSums & {
  comparison_id: string;
  supplier_id: string;
  quote_number: string;
  quote_date: string | null;
  incoterm: string | null;
  delivery_place: string;
  payment_terms: string;
  product_offered: string;
  container_type: string | null;
  purchase_id: string | null;
  quote_comparisons: { title: string; product_id: string | null } | null;
};

const QUOTE_FOR_PURCHASE_COLUMNS =
  "id, comparison_id, supplier_id, status, currency, unit_price, price_basis, roll_width_m, roll_length_m, weight_gsm, " +
  "rolls_per_container, extra_cost_per_container, lead_time_days, valid_until, quote_number, quote_date, incoterm, " +
  "delivery_place, payment_terms, product_offered, container_type, purchase_id, quote_comparisons(title, product_id)";

/**
 * Starts a purchase from a quote: the purchase gets the supplier, the quotation's number, dates and
 * terms, and one product line at the quoted price. The quote is marked accepted and linked to the
 * purchase, and the purchase page opens to fill in the rest.
 */
export async function startPurchaseFromQuote(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("supplier_quotes", "edit");
  const parsed = parseForm(startPurchaseSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const { quote_id: quoteId, destination, exchange_rate: exchangeRate, rolls } = parsed.data;

  const found = await supabase.from("supplier_quotes").select(QUOTE_FOR_PURCHASE_COLUMNS).eq("id", quoteId).maybeSingle();
  if (found.error) return dbFailure(found.error);
  if (!found.data) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  const quote = found.data as unknown as QuoteForPurchase;
  if (quote.purchase_id) return failure({ [FORM_ERROR]: ALREADY_STARTED_MESSAGE });

  const lineValues = purchaseLineFromQuote(quote);
  if (!lineValues) return failure({ [FORM_ERROR]: NO_ROLL_SIZE_MESSAGE });

  const comparison = quote.quote_comparisons;
  const notes = [
    `Started from supplier quote for "${comparison?.title ?? "comparison"}".`,
    quote.delivery_place ? `Quoted ${quote.incoterm ?? ""} ${quote.delivery_place}.`.replace(/\s+/g, " ") : "",
  ]
    .filter(Boolean)
    .join(" ");

  const purchase = await supabase
    .from("purchases")
    .insert({
      supplier_id: quote.supplier_id,
      destination,
      status: "quotation",
      currency: quote.currency,
      exchange_rate: exchangeRate,
      quotation_number: quote.quote_number,
      quotation_date: quote.quote_date,
      quote_valid_until: quote.valid_until,
      incoterm: quote.incoterm,
      payment_terms: quote.payment_terms,
      container_type: quote.container_type,
      notes,
    })
    .select("id")
    .single();
  if (purchase.error) return dbFailure(purchase.error);
  const purchaseId = (purchase.data as { id: string }).id;

  const item = await supabase.from("purchase_items").insert({
    purchase_id: purchaseId,
    product_id: comparison?.product_id ?? null,
    description: quote.product_offered || comparison?.title || "",
    rolls,
    ...lineValues,
  });
  if (item.error) {
    // Leave no half-made purchase behind.
    await supabase.from("purchases").delete().eq("id", purchaseId);
    return dbFailure(item.error);
  }

  const linked = await supabase.from("supplier_quotes").update({ purchase_id: purchaseId, status: "accepted" }).eq("id", quoteId);
  if (linked.error) console.error("Could not link a quote to its purchase", linked.error);

  refresh(quote.comparison_id);
  revalidatePath("/admin/purchases");
  redirect(`/admin/purchases/${purchaseId}`);
}
