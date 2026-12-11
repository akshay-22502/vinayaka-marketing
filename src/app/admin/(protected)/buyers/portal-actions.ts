"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { hitRateLimits } from "@/lib/admin/rate-limit";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { ADMIN_EMAIL_MESSAGE, buyerCompany, ensurePortalUser, sendPortalInvite } from "@/lib/portal/invite";
import { cleanPortalEmail, isPortalRole, type PortalRole } from "@/lib/portal/roles";

// Portal access for a buyer company: invite a person, change their role, remove access, send the
// invite again. Rows are written with the admin's session (row level security checks it); only the
// auth user for a new address is made with the service role.

const BAD_BUYER = "This buyer could not be found. Reload the page and try again.";
const INVITES_PER_HOUR = { max: 30, windowSeconds: 60 * 60 };

type MemberRow = { id: string; buyer_id: string; email: string; name: string; role: PortalRole; status: string };

function refresh(buyerId: string): void {
  revalidatePath(`/admin/buyers/${buyerId}`);
}

/**
 * Gives a person portal access to a buyer and emails them the sign-in link. Form fields: buyer_id,
 * person (a person id at this buyer, or empty), email (used when no person is picked, or the person
 * has no email), name, role. Inviting an address that already had access, even removed, gives it
 * back with the new role.
 */
export async function invitePortalMember(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, userId } = await requireAdmin("buyers", "edit");

  const buyerId = String(form.get("buyer_id") ?? "");
  if (!UUID_PATTERN.test(buyerId)) return failure({ [FORM_ERROR]: BAD_BUYER });
  const role = form.get("role");
  if (!isPortalRole(role)) return failure({ role: "Choose a role" });

  let personId: string | null = null;
  let email = cleanPortalEmail(form.get("email"));
  let name = String(form.get("name") ?? "").trim().slice(0, 200);
  const rawPerson = String(form.get("person") ?? "");
  if (rawPerson) {
    if (!UUID_PATTERN.test(rawPerson)) return failure({ person: "Choose a person from the list" });
    const person = await supabase.from("people").select("id, title, name, email").eq("id", rawPerson).eq("buyer_id", buyerId).maybeSingle();
    if (person.error) return dbFailure(person.error);
    if (!person.data) return failure({ person: "This person is not at this company any more. Reload the page." });
    const p = person.data as { id: string; title: string; name: string; email: string };
    personId = p.id;
    name ||= `${p.title} ${p.name}`.trim();
    email ||= cleanPortalEmail(p.email.split(/[\s,;]+/)[0]);
  }
  if (!email) return failure({ email: rawPerson ? "This person has no email. Type one here." : "Type a valid email address" });

  if (!(await hitRateLimits([[`portal-invite:${userId}`, INVITES_PER_HOUR]]))) {
    return failure({ [FORM_ERROR]: "Too many invites in an hour. Please wait a little and try again." });
  }

  const company = await buyerCompany(supabase, buyerId);
  if (!company) return failure({ [FORM_ERROR]: BAD_BUYER });

  const user = await ensurePortalUser(email);
  if (!user.ok) return failure({ email: user.error });

  // An address that already has a row keeps it: an active member stays active, a removed one is invited again.
  const existing = await supabase.from("portal_members").select("id, status").eq("buyer_id", buyerId).eq("email", email).maybeSingle();
  if (existing.error) return dbFailure(existing.error);
  const row = { name, person_id: personId, role, user_id: user.userId, invited_by: userId, invited_at: new Date().toISOString() };
  const previous = existing.data as { id: string; status: string } | null;
  const saved = previous
    ? await supabase
        .from("portal_members")
        .update({ ...row, status: previous.status === "removed" ? "invited" : previous.status })
        .eq("id", previous.id)
    : await supabase.from("portal_members").insert({ ...row, buyer_id: buyerId, email, status: "invited" });
  if (saved.error) {
    if ((saved.error as { code?: string }).code === "23514" && /admin/.test(saved.error.message)) return failure({ email: ADMIN_EMAIL_MESSAGE });
    return dbFailure(saved.error);
  }

  try {
    await sendPortalInvite({ email, name }, company, role);
  } catch (error) {
    console.error("Could not email the portal invite", error);
    refresh(buyerId);
    return failure({ [FORM_ERROR]: `Access was given, but the invite email could not be sent. Use "Send invite again" in a minute.` });
  }

  refresh(buyerId);
  return { ok: true };
}

async function loadMember(id: string): Promise<{ supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"]; member: MemberRow | null }> {
  const { supabase } = await requireAdmin("buyers", "edit");
  if (!UUID_PATTERN.test(id)) return { supabase, member: null };
  const { data } = await supabase.from("portal_members").select("id, buyer_id, email, name, role, status").eq("id", id).maybeSingle();
  return { supabase, member: (data as MemberRow | null) ?? null };
}

function back(buyerId: string, note: string): never {
  refresh(buyerId);
  redirect(`/admin/buyers/${buyerId}?portal=${note}#portal-heading`);
}

/** Changes a member's role (form fields: id, role). */
export async function setPortalMemberRole(form: FormData): Promise<void> {
  const { supabase, member } = await loadMember(String(form.get("id") ?? ""));
  const role = form.get("role");
  if (!member || !isPortalRole(role)) redirect("/admin/buyers");
  const { error } = await supabase.from("portal_members").update({ role }).eq("id", member.id);
  back(member.buyer_id, error ? "failed" : "role");
}

/** Takes a member's access away (form field: id). They are signed out of the portal on their next page. */
export async function removePortalMember(form: FormData): Promise<void> {
  const { supabase, member } = await loadMember(String(form.get("id") ?? ""));
  if (!member) redirect("/admin/buyers");
  const { error } = await supabase.from("portal_members").update({ status: "removed" }).eq("id", member.id);
  back(member.buyer_id, error ? "failed" : "removed");
}

/** Emails the invite again; for a removed member, gives access back first (form field: id). */
export async function resendPortalInvite(form: FormData): Promise<void> {
  const { supabase, member } = await loadMember(String(form.get("id") ?? ""));
  if (!member) redirect("/admin/buyers");
  const { userId } = await requireAdmin("buyers", "edit");
  if (!(await hitRateLimits([[`portal-invite:${userId}`, INVITES_PER_HOUR]]))) back(member.buyer_id, "limit");
  if (member.status === "removed") {
    const { error } = await supabase.from("portal_members").update({ status: "invited", invited_at: new Date().toISOString() }).eq("id", member.id);
    if (error) back(member.buyer_id, "failed");
  }
  const company = (await buyerCompany(supabase, member.buyer_id)) ?? "your company";
  try {
    await sendPortalInvite({ email: member.email, name: member.name }, company, member.role);
  } catch (error) {
    console.error("Could not email the portal invite", error);
    back(member.buyer_id, "email-failed");
  }
  back(member.buyer_id, "sent");
}
