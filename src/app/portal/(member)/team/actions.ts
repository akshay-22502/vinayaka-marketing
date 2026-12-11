"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { hitRateLimits } from "@/lib/admin/rate-limit";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { ensurePortalUser, sendPortalInvite } from "@/lib/portal/invite";
import { notePortalChange } from "@/lib/portal/notes";
import { PORTAL_ROLE_LABELS, cleanPortalEmail, isPortalRole, portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";
import { getServiceClient } from "@/lib/supabase/service";

// The portal's Team page: an Owner adds colleagues, changes their roles or removes them. The company
// is always the one the Owner is signed in for. An Owner cannot change or remove themselves, so a
// company always keeps the Owner who is acting.

const NOT_ALLOWED = "Only an Owner of your company can add or change team members.";
const INVITES_PER_HOUR = { max: 10, windowSeconds: 60 * 60 };

async function requireTeamOwner() {
  const session = await requirePortal();
  return { ...session, allowed: portalCan(session.current.role, "manage_team") };
}

/** Adds a colleague (form fields: email, name, role) and emails them the invite. */
export async function inviteColleague(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { current, email: ownerEmail, userId, allowed } = await requireTeamOwner();
  if (!allowed) return failure({ [FORM_ERROR]: NOT_ALLOWED });
  const email = cleanPortalEmail(form.get("email"));
  if (!email) return failure({ email: "Type a valid email address" });
  const role = form.get("role");
  if (!isPortalRole(role)) return failure({ role: "Choose a role" });
  const name = String(form.get("name") ?? "").trim().slice(0, 200);
  if (!(await hitRateLimits([[`portal-team-invite:${userId}`, INVITES_PER_HOUR]]))) {
    return failure({ [FORM_ERROR]: "Too many invites in an hour. Please wait a little and try again." });
  }

  const service = getServiceClient();
  const existing = await service.from("portal_members").select("id, status").eq("buyer_id", current.buyer_id).eq("email", email).maybeSingle();
  if (existing.error) return failure({ [FORM_ERROR]: "Could not add this person. Please try again." });
  const previous = existing.data as { id: string; status: string } | null;
  if (previous && previous.status !== "removed") return failure({ email: "This person is already in your team." });

  const user = await ensurePortalUser(email);
  if (!user.ok) return failure({ email: "This email cannot be added. Use another address, or ask TerraTechBharat." });

  const row = { name, role, user_id: user.userId, invited_by: userId, invited_at: new Date().toISOString(), status: "invited" };
  const saved = previous
    ? await service.from("portal_members").update(row).eq("id", previous.id)
    : await service.from("portal_members").insert({ ...row, buyer_id: current.buyer_id, email });
  if (saved.error) {
    console.error("Could not add the colleague", saved.error);
    return failure({ [FORM_ERROR]: "Could not add this person. Please try again." });
  }
  await notePortalChange(current.buyer_id, ownerEmail, `added ${email} to the portal as ${PORTAL_ROLE_LABELS[role]}.`);

  try {
    await sendPortalInvite({ email, name }, current.company, role);
  } catch (error) {
    console.error("Could not email the colleague's invite", error);
    revalidatePath("/portal/team");
    return failure({ [FORM_ERROR]: `${email} was added, but the invite email could not be sent. They can still sign in at the portal with their email.` });
  }
  revalidatePath("/portal/team");
  return { ok: true };
}

/** A member of the Owner's current company other than the Owner, by id. */
async function colleague(id: string, buyerId: string, selfId: string) {
  if (!UUID_PATTERN.test(id)) return null;
  const { data } = await getServiceClient().from("portal_members").select("id, email, user_id, buyer_id, status").eq("id", id).maybeSingle();
  const row = data as { id: string; email: string; user_id: string | null; buyer_id: string; status: string } | null;
  if (!row || row.buyer_id !== buyerId || row.status === "removed" || row.user_id === selfId) return null;
  return row;
}

/** Changes a colleague's role (form fields: id, role). */
export async function changeColleagueRole(form: FormData): Promise<void> {
  const { current, email, userId, allowed } = await requireTeamOwner();
  const role = form.get("role");
  const member = allowed ? await colleague(String(form.get("id") ?? ""), current.buyer_id, userId) : null;
  if (member && isPortalRole(role)) {
    await getServiceClient().from("portal_members").update({ role }).eq("id", member.id);
    await notePortalChange(current.buyer_id, email, `made ${member.email} ${PORTAL_ROLE_LABELS[role]} in the portal.`);
  }
  revalidatePath("/portal/team");
  redirect("/portal/team?saved=role");
}

/** Removes a colleague's access (form field: id). */
export async function removeColleague(form: FormData): Promise<void> {
  const { current, email, userId, allowed } = await requireTeamOwner();
  const member = allowed ? await colleague(String(form.get("id") ?? ""), current.buyer_id, userId) : null;
  if (member) {
    await getServiceClient().from("portal_members").update({ status: "removed" }).eq("id", member.id);
    await notePortalChange(current.buyer_id, email, `removed ${member.email} from the portal.`);
  }
  revalidatePath("/portal/team");
  redirect("/portal/team?saved=removed");
}
