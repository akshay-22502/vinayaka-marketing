"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { companyHref, personSchema, type CompanyRef } from "@/lib/admin/people";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";

// People at buyers and suppliers. Everything runs with the admin's own session, so row level
// security is the real permission check. Database triggers keep one main contact per company and
// copy their name into the company's contact_person.

const BAD_ID_MESSAGE = "This person could not be found. Reload the page and try again.";

type PersonCompany = { buyer_id: string | null; supplier_id: string | null };

function companyOf(row: PersonCompany): CompanyRef | null {
  if (row.buyer_id) return { kind: "buyer", id: row.buyer_id };
  if (row.supplier_id) return { kind: "supplier", id: row.supplier_id };
  return null;
}

function refresh(...companies: (CompanyRef | null)[]): void {
  revalidatePath("/admin/people");
  for (const company of companies) {
    if (!company) continue;
    revalidatePath(companyHref(company));
    revalidatePath(company.kind === "buyer" ? "/admin/buyers" : "/admin/suppliers");
  }
}

/**
 * Adds a person (then goes back to their company's page), or saves the one named by the form's
 * hidden `id`.
 */
export async function savePerson(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("people", "edit");

  const parsed = parseForm(personSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const company = companyOf(parsed.data);

  const rawId = form.get("id");
  if (rawId === null || rawId === "") {
    const inserted = await supabase.from("people").insert(parsed.data).select("id").single();
    if (inserted.error) {
      // The company was deleted in another window.
      if ((inserted.error as { code?: unknown }).code === "23503") return failure({ company: "This company no longer exists. Choose another one." });
      return dbFailure(inserted.error);
    }
    refresh(company);
    redirect(company ? `${companyHref(company)}#people-heading` : "/admin/people");
  }

  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });

  const before = await supabase.from("people").select("buyer_id, supplier_id").eq("id", rawId).maybeSingle();
  if (before.error) return dbFailure(before.error);
  if (!before.data) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });

  // select("id") shows whether the row was there: an update of a deleted row changes nothing and is no error.
  const updated = await supabase.from("people").update(parsed.data).eq("id", rawId).select("id");
  if (updated.error) {
    if ((updated.error as { code?: unknown }).code === "23503") return failure({ company: "This company no longer exists. Choose another one." });
    return dbFailure(updated.error);
  }
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });

  refresh(company, companyOf(before.data as PersonCompany));
  revalidatePath(`/admin/people/${rawId}`);
  return { ok: true };
}

/** Deletes a person. If they were the main contact, the next person at the company takes over. */
export async function deletePerson(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("people", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });

  const deleted = await supabase.from("people").delete().eq("id", id).select("buyer_id, supplier_id");
  if (deleted.error) return dbFailure(deleted.error);

  const row = deleted.data?.[0] as PersonCompany | undefined;
  refresh(row ? companyOf(row) : null);
  return { ok: true };
}
