"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";
import {
  EMAIL_TAKEN_MESSAGE,
  ROLE_TAKEN_MESSAGE,
  SUPER_ADMIN_MESSAGE,
  levelRows,
  memberSchema,
  newMemberSchema,
  parseCountries,
  parseSectionLevels,
  passwordSchema,
  roleSchema,
} from "@/lib/admin/team";
import { getServiceClient } from "@/lib/supabase/service";

// Admin > Team: super admins only. Rows are written with the super admin's own session (row level
// security lets only a super admin change them, and never a super admin's row); only the sign-in
// accounts themselves (Supabase Auth) need the service role.

const BAD_ID_MESSAGE = "This could not be found. Reload the page and try again.";

function refresh(): void {
  revalidatePath("/admin/team", "layout");
}

function idFrom(form: FormData): string | null | undefined {
  const raw = form.get("id");
  if (raw === null || raw === "") return null;
  return typeof raw === "string" && UUID_PATTERN.test(raw) ? raw : undefined;
}

// Roles --------------------------------------------------------------------------------------------

/** Adds a role, or saves the one named by the hidden `id`, with its section levels. */
export async function saveRole(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireSuperAdmin();
  const id = idFrom(form);
  if (id === undefined) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(roleSchema, form);
  const levels = parseSectionLevels(form, false);
  if (!parsed.ok || !levels.ok) return failure({ ...(parsed.ok ? {} : parsed.errors), ...(levels.ok ? {} : levels.errors) });

  const saved =
    id === null
      ? await supabase.from("admin_roles").insert(parsed.data).select("id").single()
      : await supabase.from("admin_roles").update({ ...parsed.data, updated_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
  if (saved.error) {
    if ((saved.error as { code?: unknown }).code === "23505") return failure({ name: ROLE_TAKEN_MESSAGE });
    return dbFailure(saved.error);
  }
  if (!saved.data) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  const roleId = (saved.data as { id: string }).id;

  const cleared = await supabase.from("admin_role_sections").delete().eq("role_id", roleId);
  if (cleared.error) return dbFailure(cleared.error);
  const rows = levelRows("role_id", roleId, levels.levels);
  if (rows.length) {
    const inserted = await supabase.from("admin_role_sections").insert(rows);
    if (inserted.error) return dbFailure(inserted.error);
  }
  refresh();
  if (id === null) redirect(`/admin/team/roles/${roleId}?saved=1`);
  return { ok: true };
}

/** Deletes a role. Its team members keep only their own section levels until given another role. */
export async function deleteRole(id: string): Promise<ActionResult> {
  const { supabase } = await requireSuperAdmin();
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const { error } = await supabase.from("admin_roles").delete().eq("id", id);
  if (error) return dbFailure(error);
  refresh();
  return { ok: true };
}

// Team members ---------------------------------------------------------------------------------------

/**
 * Adds a team member: a sign-in account (email confirmed, the password given here) and their admin
 * row with role, countries and own section levels. Their codes go to their code email, or to the
 * super admin when that is blank.
 */
export async function createMember(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, userId } = await requireSuperAdmin();
  const parsed = parseForm(newMemberSchema, form);
  const countries = parseCountries(form);
  const levels = parseSectionLevels(form, true);
  if (!parsed.ok || !countries.ok || !levels.ok) {
    return failure({ ...(parsed.ok ? {} : parsed.errors), ...(countries.ok ? {} : countries.errors), ...(levels.ok ? {} : levels.errors) });
  }

  const service = getServiceClient();
  const created = await service.auth.admin.createUser({ email: parsed.data.email, password: parsed.data.password, email_confirm: true });
  if (created.error || !created.data.user) {
    if (created.error?.code === "email_exists" || created.error?.status === 422) return failure({ email: EMAIL_TAKEN_MESSAGE });
    console.error("Could not create the sign-in account", created.error);
    return failure({ [FORM_ERROR]: "Could not create the account. Please try again." });
  }
  const memberId = created.data.user.id;

  const row = await supabase.from("admins").insert({
    user_id: memberId,
    name: parsed.data.name,
    email: parsed.data.email,
    role_id: parsed.data.role_id,
    code_email: parsed.data.code_email,
    countries: countries.countries,
    is_super: false,
    active: true,
  });
  const sections = row.error ? null : levelRows("user_id", memberId, levels.levels);
  const levelsSaved = sections?.length ? await supabase.from("admin_user_sections").insert(sections) : { error: null };
  if (row.error || levelsSaved.error) {
    // Do not leave a sign-in account without its admin row behind.
    await service.auth.admin.deleteUser(memberId).catch(() => undefined);
    return dbFailure((row.error ?? levelsSaved.error)!);
  }
  console.info(`Team member ${memberId} added by ${userId}`);
  refresh();
  redirect(`/admin/team/${memberId}?saved=1`);
}

/** Saves a team member's name, role, countries and own section levels. */
export async function saveMember(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireSuperAdmin();
  const id = idFrom(form);
  if (!id) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(memberSchema, form);
  const countries = parseCountries(form);
  const levels = parseSectionLevels(form, true);
  if (!parsed.ok || !countries.ok || !levels.ok) {
    return failure({ ...(parsed.ok ? {} : parsed.errors), ...(countries.ok ? {} : countries.errors), ...(levels.ok ? {} : levels.errors) });
  }

  const saved = await supabase
    .from("admins")
    .update({ ...parsed.data, countries: countries.countries, updated_at: new Date().toISOString() })
    .eq("user_id", id)
    .eq("is_super", false)
    .select("user_id");
  if (saved.error) return dbFailure(saved.error);
  if (!saved.data?.length) return failure({ [FORM_ERROR]: SUPER_ADMIN_MESSAGE });

  const cleared = await supabase.from("admin_user_sections").delete().eq("user_id", id);
  if (cleared.error) return dbFailure(cleared.error);
  const rows = levelRows("user_id", id, levels.levels);
  if (rows.length) {
    const inserted = await supabase.from("admin_user_sections").insert(rows);
    if (inserted.error) return dbFailure(inserted.error);
  }
  refresh();
  return { ok: true };
}

/** Turns a team member off (signed out at once: the database stops treating them as an admin) or on again. */
export async function setMemberActive(id: string, active: boolean): Promise<ActionResult> {
  const { supabase } = await requireSuperAdmin();
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const saved = await supabase
    .from("admins")
    .update({ active: active === true, updated_at: new Date().toISOString() })
    .eq("user_id", id)
    .eq("is_super", false)
    .select("user_id");
  if (saved.error) return dbFailure(saved.error);
  if (!saved.data?.length) return failure({ [FORM_ERROR]: SUPER_ADMIN_MESSAGE });
  if (active !== true) {
    // is_admin() is already false for them; also forget their verified sessions, so turning them
    // on again later still asks for a new code.
    const forgotten = await getServiceClient().from("admin_verified_sessions").delete().eq("user_id", id);
    if (forgotten.error) console.error("Could not forget the sessions", forgotten.error);
  }
  refresh();
  return { ok: true };
}

/** Sets a new password for a team member (to give them on WhatsApp or a call). */
export async function setMemberPassword(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireSuperAdmin();
  const id = idFrom(form);
  if (!id) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const parsed = parseForm(passwordSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const service = getServiceClient();
  const member = await service.from("admins").select("is_super").eq("user_id", id).maybeSingle();
  if (member.error) return dbFailure(member.error);
  if (!member.data) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  if ((member.data as { is_super: boolean }).is_super) return failure({ [FORM_ERROR]: SUPER_ADMIN_MESSAGE });
  const updated = await service.auth.admin.updateUserById(id, { password: parsed.data.password });
  if (updated.error) {
    console.error("Could not set the password", updated.error);
    return failure({ password: "Could not set the password. Try another one." });
  }
  return { ok: true };
}

/** Removes a team member and their sign-in account. Their lines in the sign-in log stay. */
export async function deleteMember(id: string): Promise<ActionResult> {
  const { supabase } = await requireSuperAdmin();
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) return failure({ [FORM_ERROR]: BAD_ID_MESSAGE });
  const removed = await supabase.from("admins").delete().eq("user_id", id).eq("is_super", false).select("user_id");
  if (removed.error) return dbFailure(removed.error);
  if (!removed.data?.length) return failure({ [FORM_ERROR]: SUPER_ADMIN_MESSAGE });
  const deleted = await getServiceClient().auth.admin.deleteUser(id);
  if (deleted.error) console.error("Could not delete the sign-in account", deleted.error);
  refresh();
  return { ok: true };
}
