"use server";

import { revalidatePath } from "next/cache";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { parsePriceForm, rateErrorKey } from "@/lib/admin/prices";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";

// Price tracker: add the day's rates for a product, fix one, or delete one.

const BAD_ID_MESSAGE = "This rate could not be found. Reload the page and try again.";
const PRODUCT_GONE_MESSAGE = "This product no longer exists. Choose another one.";
const GRADE_GONE_MESSAGE = "This grade no longer exists. Choose it again.";
const PORT_GONE_MESSAGE = "This port no longer exists. Choose another one.";
const ONE_RATE_MESSAGE = "A saved rate is changed one at a time.";

function refresh(): void {
  revalidatePath("/admin/prices");
}

/** Adds the posted rates, or saves the one rate named by the form's hidden `id`. */
export async function savePriceRates(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("prices", "edit");
  const rawId = form.get("id");
  const id = rawId === null || rawId === "" ? null : typeof rawId === "string" && UUID_PATTERN.test(rawId) ? rawId : undefined;
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });

  const parsed = parsePriceForm(form);
  if (!parsed.ok) return failure(parsed.errors);
  const { head, rates } = parsed;
  if (id !== null && rates.length !== 1) return failure({ rates: ONE_RATE_MESSAGE });

  // Copy the product, grade and port names, so a rate reads right after they change.
  const portIds = [...new Set(rates.map((rate) => rate.port_id).filter((value): value is string => value !== null))];
  const [product, grade, ports] = await Promise.all([
    supabase.from("products").select("id, name").eq("id", head.product_id).maybeSingle(),
    head.spec_model_id ? supabase.from("spec_models").select("id, code, product_id").eq("id", head.spec_model_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    portIds.length ? supabase.from("ports").select("id, name").in("id", portIds) : Promise.resolve({ data: [], error: null }),
  ]);
  for (const result of [product, grade, ports]) if (result.error) return dbFailure(result.error);
  if (!product.data) return failure({ product_id: PRODUCT_GONE_MESSAGE });
  const gradeRow = grade.data as { id: string; code: string; product_id: string } | null;
  if (head.spec_model_id && (!gradeRow || gradeRow.product_id !== head.product_id)) return failure({ spec_model_id: GRADE_GONE_MESSAGE });
  const portNames = new Map(((ports.data ?? []) as { id: string; name: string }[]).map((port) => [port.id, port.name]));
  const portErrors: Record<string, string> = {};
  rates.forEach((rate, index) => {
    if (rate.port_id && !portNames.has(rate.port_id)) portErrors[rateErrorKey(index, "port_id")] = PORT_GONE_MESSAGE;
  });
  if (Object.keys(portErrors).length) return failure(portErrors);

  const rows = rates.map((rate) => ({
    rate_date: head.rate_date,
    product_id: head.product_id,
    product_name: (product.data as { name: string }).name,
    spec_model_id: head.spec_model_id,
    grade: gradeRow?.code ?? "",
    notes: head.notes,
    price: rate.price,
    currency: rate.currency,
    unit: rate.unit,
    incoterm: rate.incoterm,
    port_id: rate.port_id,
    place: rate.port_id ? (portNames.get(rate.port_id) ?? "") : rate.place,
  }));

  const result =
    id === null
      ? await supabase.from("price_rates").insert(rows).select("id")
      : await supabase.from("price_rates").update(rows[0]).eq("id", id).select("id");
  if (result.error) return dbFailure(result.error);
  if (!result.data || result.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh();
  return { ok: true };
}

/** Deletes one rate. */
export async function deletePriceRate(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("prices", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const { error } = await supabase.from("price_rates").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}
