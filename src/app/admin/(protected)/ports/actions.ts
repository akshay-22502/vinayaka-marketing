"use server";

import { revalidatePath } from "next/cache";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { PORT_TAKEN_MESSAGE, portSchema } from "@/lib/admin/ports";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";

// Ports we ship from and deliver to. Admin-only; the quote maker picks from them.

const BAD_ID_MESSAGE = "This port could not be found. Reload the page and try again.";

function refresh(): void {
  revalidatePath("/admin/ports");
  revalidatePath("/admin/quotations", "layout");
}

/** Adds a port, or saves the one named by the form's hidden `id`. */
export async function savePort(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("ports", "edit");
  const raw = form.get("id");
  const id = raw === null || raw === "" ? null : typeof raw === "string" && UUID_PATTERN.test(raw) ? raw : undefined;
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(portSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  const result =
    id === null
      ? await supabase.from("ports").insert(parsed.data).select("id")
      : await supabase.from("ports").update(parsed.data).eq("id", id).select("id");
  if (result.error) {
    if ((result.error as { code?: unknown }).code === "23505") return failure({ name: PORT_TAKEN_MESSAGE });
    return dbFailure(result.error);
  }
  if (!result.data || result.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  refresh();
  return { ok: true };
}

/** Deletes a port. Quotations that named it keep the port's name as it was. */
export async function deletePort(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("ports", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const { error } = await supabase.from("ports").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}
