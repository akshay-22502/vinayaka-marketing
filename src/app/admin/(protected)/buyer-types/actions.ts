"use server";

import { revalidatePath } from "next/cache";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { BUYER_TYPE_NAME_TAKEN_MESSAGE, buyerTypeSchema } from "@/lib/admin/buyers";
import { dbFailure } from "@/lib/admin/crud";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";

// The types a wholesale buyer can have (Trader, Contractor...). Admin-only; the buyer pages show them.

const BAD_ID_MESSAGE = "This type could not be found. Reload the page and try again.";

function refresh(): void {
  revalidatePath("/admin/buyer-types");
  revalidatePath("/admin/buyers", "layout");
}

/** Adds a type, or renames / reorders the one named by the form's hidden `id`. */
export async function saveBuyerType(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyer_types", "edit");

  const raw = form.get("id");
  const id = raw === null || raw === "" ? null : typeof raw === "string" && UUID_PATTERN.test(raw) ? raw : undefined;
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(buyerTypeSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  const result =
    id === null
      ? await supabase.from("buyer_types").insert(parsed.data).select("id")
      : await supabase.from("buyer_types").update(parsed.data).eq("id", id).select("id");
  if (result.error) {
    if ((result.error as { code?: unknown }).code === "23505") return failure({ name: BUYER_TYPE_NAME_TAKEN_MESSAGE });
    return dbFailure(result.error);
  }
  if (!result.data || result.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });

  refresh();
  return { ok: true };
}

/** Deletes a type. Its buyers stay, without a type. */
export async function deleteBuyerType(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyer_types", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });

  const { error } = await supabase.from("buyer_types").delete().eq("id", id);
  if (error) return dbFailure(error);

  refresh();
  return { ok: true };
}
