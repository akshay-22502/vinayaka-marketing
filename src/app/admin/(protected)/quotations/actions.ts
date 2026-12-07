"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { QUOTATION_COLUMNS, addDays, quotationSchema, todayInIndia, DEFAULT_VALID_DAYS, type QuotationRow } from "@/lib/admin/quotations";
import { requireAdmin } from "@/lib/admin/require-admin";
import { portLabel } from "@/lib/admin/ports";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";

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

/** Creates a quotation (then opens it, ready to download) or saves the one named by `id`. */
export async function saveQuotation(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  const id = postedId(form);
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(quotationSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const input = parsed.data;

  const product = await supabase.from("products").select("id, name").eq("id", input.product_id).maybeSingle();
  if (product.error) return dbFailure(product.error);
  if (!product.data) return failure({ product_id: PRODUCT_GONE_MESSAGE });

  let grade = "";
  if (input.spec_model_id) {
    const model = await supabase.from("spec_models").select("code").eq("id", input.spec_model_id).eq("product_id", input.product_id).maybeSingle();
    if (model.error) return dbFailure(model.error);
    if (!model.data) return failure({ spec_model_id: GRADE_GONE_MESSAGE });
    grade = (model.data as { code: string }).code;
  }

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
    product_name: (product.data as { name: string }).name,
    grade,
    port_of_loading: input.port_of_loading_id ? (portNames.get(input.port_of_loading_id) ?? "") : "",
    port_of_discharge: input.port_of_discharge_id ? (portNames.get(input.port_of_discharge_id) ?? "") : "",
  };

  if (id === null) {
    const inserted = await supabase.from("sales_quotations").insert(row).select("id").single();
    if (inserted.error) return dbFailure(inserted.error);
    const newId = (inserted.data as { id: string }).id;
    refresh();
    redirect(`/admin/quotations/${newId}?saved=1`);
  }

  const updated = await supabase.from("sales_quotations").update(row).eq("id", id).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh(id);
  return { ok: true };
}

export async function deleteQuotation(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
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
  const { supabase } = await requireAdmin();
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
  refresh();
  redirect(`/admin/quotations/${newId}`);
}
