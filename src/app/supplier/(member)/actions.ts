"use server";

import { revalidatePath } from "next/cache";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { hitRateLimits } from "@/lib/admin/rate-limit";
import { parseForm } from "@/lib/admin/schemas";
import { supplierRateSchema } from "@/lib/supplier-portal/rates";
import { requireSupplierPortal } from "@/lib/supplier-portal/session";
import { getServiceClient } from "@/lib/supabase/service";

// The supplier portal's Products page: a supplier's person saves a new price for one of their
// products. The supplier is always the one they are signed in for (from the session), and the
// product must be one of that supplier's active products. The price is added (never changed), so
// the old one stays in the history. Written by the server: suppliers have no write access.

const SAVES_PER_HOUR = { max: 200, windowSeconds: 60 * 60 };

export async function saveSupplierRate(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { current, email, userId } = await requireSupplierPortal();
  const parsed = parseForm(supplierRateSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const input = parsed.data;

  if (!(await hitRateLimits([[`supplier-rate:${userId}`, SAVES_PER_HOUR]]))) {
    return failure({ [FORM_ERROR]: "Too many saves in an hour. Please wait a little and try again." });
  }

  const service = getServiceClient();
  const product = await service.from("supplier_products").select("id, supplier_id, active").eq("id", input.supplier_product_id).maybeSingle();
  const row = product.data as { id: string; supplier_id: string; active: boolean } | null;
  if (product.error || !row || row.supplier_id !== current.supplier_id || !row.active) {
    return failure({ [FORM_ERROR]: "This product is no longer on your list. Reload the page." });
  }

  const { error } = await service.from("supplier_rates").insert({
    supplier_product_id: row.id,
    supplier_id: current.supplier_id,
    price: input.price,
    currency: input.currency,
    unit: input.unit,
    incoterm: input.incoterm,
    place: input.place,
    min_order: input.min_order,
    lead_time: input.lead_time,
    notes: input.notes,
    entered_by: userId,
    entered_by_kind: "supplier",
    entered_by_name: (current.name || email).slice(0, 254),
    member_id: current.id,
  });
  if (error) {
    console.error("Could not save the supplier price", error);
    return failure({ [FORM_ERROR]: "Could not save. Please try again." });
  }
  revalidatePath("/supplier");
  revalidatePath(`/admin/suppliers/${current.supplier_id}`);
  return { ok: true };
}
