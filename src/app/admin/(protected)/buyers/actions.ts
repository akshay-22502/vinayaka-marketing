"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { buyerLogSchema } from "@/lib/admin/buyer-logs";
import { buyerNoteEditSchema, buyerNoteSchema, buyerSchema, newBuyerSchema } from "@/lib/admin/buyers";
import { dbFailure } from "@/lib/admin/crud";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm, parseInput } from "@/lib/admin/schemas";

// The wholesale buyers list. Everything runs with the admin's own session, so row level security is
// the real permission check. Only the admin buyer pages are refreshed: the public site shows nothing
// from these tables.

const BAD_ID_MESSAGE = "This buyer could not be found. Reload the page and try again.";

function refresh(id?: string): void {
  revalidatePath("/admin/buyers");
  if (id) revalidatePath(`/admin/buyers/${id}`);
}

/**
 * Creates a buyer (then opens its page, where notes are added), or saves the details of the one named
 * by the form's hidden `id`. The status of an existing buyer is not part of this form: it changes
 * through a note, so the log shows when.
 */
export async function saveBuyer(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");

  const rawId = form.get("id");
  if (rawId === null || rawId === "") {
    const parsed = parseForm(newBuyerSchema, form);
    if (!parsed.ok) return failure(parsed.errors);
    const inserted = await supabase.from("wholesale_buyers").insert(parsed.data).select("id").single();
    if (inserted.error) return dbFailure(inserted.error);
    const id = (inserted.data as { id: string }).id;
    refresh();
    redirect(`/admin/buyers/${id}`);
  }

  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(buyerSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  // select("id") shows whether the row was there: an update of a deleted row changes nothing and is no error.
  const updated = await supabase.from("wholesale_buyers").update(parsed.data).eq("id", rawId).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });

  refresh(rawId);
  return { ok: true };
}

/** Deletes a buyer and all of its notes. */
export async function deleteBuyer(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });

  const { error } = await supabase.from("wholesale_buyers").delete().eq("id", id);
  if (error) return dbFailure(error);

  refresh();
  return { ok: true };
}

/**
 * Adds a note to a buyer. When the form's status differs from the buyer's status at page load, the
 * note also records that status and a database trigger moves the buyer to it in the same insert.
 */
export async function addBuyerNote(buyerId: unknown, input: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");

  if (typeof buyerId !== "string" || !UUID_PATTERN.test(buyerId)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseInput(buyerNoteSchema, input);
  if (!parsed.ok) return failure(parsed.errors);

  const { error } = await supabase.from("wholesale_buyer_notes").insert({ buyer_id: buyerId, ...parsed.data });
  if (error) {
    // The buyer was deleted in another window.
    if ((error as { code?: unknown }).code === "23503") return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
    return dbFailure(error);
  }

  refresh(buyerId);
  return { ok: true };
}

const NOTE_GONE_MESSAGE = "This note could not be found. Reload the page.";

/**
 * Changes a note's text, contact method and status. When the status on the note changes, the buyer
 * moves to the status of its newest note that records one, so the newest step in the log wins (marking
 * an old note "Contacted" moves a "Not contacted" buyer, and does not undo a later "Quote sent").
 */
export async function updateBuyerNote(noteId: unknown, input: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");

  if (typeof noteId !== "string" || !UUID_PATTERN.test(noteId)) return failure({ [FORM_ERROR]: NOTE_GONE_MESSAGE });
  const parsed = parseInput(buyerNoteEditSchema, input);
  if (!parsed.ok) return failure(parsed.errors);

  const before = await supabase.from("wholesale_buyer_notes").select("buyer_id, status").eq("id", noteId).maybeSingle();
  if (before.error) return dbFailure(before.error);
  if (!before.data) return failure({ [FORM_ERROR]: NOTE_GONE_MESSAGE });
  const { buyer_id: buyerId, status: oldStatus } = before.data as { buyer_id: string; status: string | null };

  const updated = await supabase.from("wholesale_buyer_notes").update(parsed.data).eq("id", noteId).select("id");
  if (updated.error) return dbFailure(updated.error);
  if (!updated.data || updated.data.length === 0) return failure({ [FORM_ERROR]: NOTE_GONE_MESSAGE });

  if (parsed.data.status !== oldStatus) {
    const newest = await supabase
      .from("wholesale_buyer_notes")
      .select("status")
      .eq("buyer_id", buyerId)
      .not("status", "is", null)
      .order("created_at", { ascending: false })
      .limit(1);
    if (newest.error) return dbFailure(newest.error);
    const status = (newest.data?.[0] as { status?: string } | undefined)?.status;
    // No note records a status any more: the buyer keeps the one it has, as when a note is deleted.
    if (status) {
      const moved = await supabase.from("wholesale_buyers").update({ status }).eq("id", buyerId).neq("status", status);
      if (moved.error) return dbFailure(moved.error);
    }
  }

  refresh(buyerId);
  return { ok: true };
}

/** Deletes one note. The buyer's status stays as it is. */
export async function deleteBuyerNote(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: "This note could not be found. Reload the page." });

  const deleted = await supabase.from("wholesale_buyer_notes").delete().eq("id", id).select("buyer_id");
  if (deleted.error) return dbFailure(deleted.error);

  const buyerId = (deleted.data?.[0] as { buyer_id?: string } | undefined)?.buyer_id;
  refresh(buyerId);
  return { ok: true };
}

// Email and call logs -----------------------------------------------------------------------------

const LOG_GONE_MESSAGE = "This entry could not be found. Reload the page.";

/**
 * Adds an email or call entry to a buyer's log. A database trigger copies the newest entry's
 * status onto the buyer (email_status / call_status), which the buyers list shows and filters by.
 * The company status is not touched.
 */
export async function addBuyerLog(buyerId: unknown, input: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");
  if (typeof buyerId !== "string" || !UUID_PATTERN.test(buyerId)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseInput(buyerLogSchema, input);
  if (!parsed.ok) return failure(parsed.errors);

  const { error } = await supabase.from("wholesale_buyer_logs").insert({ buyer_id: buyerId, ...parsed.data });
  if (error) {
    if ((error as { code?: unknown }).code === "23503") return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
    return dbFailure(error);
  }
  refresh(buyerId);
  return { ok: true };
}

/** Changes an email or call entry (what happened, the note, the dates). Its kind stays. */
export async function updateBuyerLog(logId: unknown, input: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");
  if (typeof logId !== "string" || !UUID_PATTERN.test(logId)) return failure({ [FORM_ERROR]: LOG_GONE_MESSAGE });
  const parsed = parseInput(buyerLogSchema, input);
  if (!parsed.ok) return failure(parsed.errors);

  const { kind, ...changes } = parsed.data;
  const updated = await supabase.from("wholesale_buyer_logs").update(changes).eq("id", logId).eq("kind", kind).select("buyer_id");
  if (updated.error) return dbFailure(updated.error);
  const buyerId = (updated.data?.[0] as { buyer_id?: string } | undefined)?.buyer_id;
  if (!buyerId) return failure({ [FORM_ERROR]: LOG_GONE_MESSAGE });
  refresh(buyerId);
  return { ok: true };
}

/** Deletes one email or call entry; the buyer takes the status of the newest one left. */
export async function deleteBuyerLog(id: string): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: LOG_GONE_MESSAGE });
  const deleted = await supabase.from("wholesale_buyer_logs").delete().eq("id", id).select("buyer_id");
  if (deleted.error) return dbFailure(deleted.error);
  refresh((deleted.data?.[0] as { buyer_id?: string } | undefined)?.buyer_id);
  return { ok: true };
}

// Campaign log --------------------------------------------------------------------------------------

/**
 * Marks one campaign email as replied to (or takes the mark off). Follow-up campaigns that skip
 * replied buyers then leave this buyer out. The company status is not touched.
 */
export async function setCampaignReplied(recipientId: unknown, replied: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("buyers", "edit");
  if (typeof recipientId !== "string" || !UUID_PATTERN.test(recipientId)) return failure({ [FORM_ERROR]: LOG_GONE_MESSAGE });
  const updated = await supabase
    .from("email_campaign_recipients")
    .update({ replied_at: replied === true ? new Date().toISOString() : null })
    .eq("id", recipientId)
    .not("buyer_id", "is", null)
    .select("buyer_id");
  if (updated.error) return dbFailure(updated.error);
  const buyerId = (updated.data?.[0] as { buyer_id?: string } | undefined)?.buyer_id;
  if (!buyerId) return failure({ [FORM_ERROR]: LOG_GONE_MESSAGE });
  refresh(buyerId);
  return { ok: true };
}
