import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";
import { PORTAL_ROLE_LABELS, type PortalRole } from "./roles";

export const ADMIN_EMAIL_MESSAGE =
  "This email is an admin account, so it cannot get portal access. Use another address (for a test, a Gmail address with +portal before the @ works).";

/** The portal sign-in link for an address, as put in invite emails. */
export function portalLoginUrl(email: string): string {
  return `${env.NEXT_PUBLIC_SITE_URL}/portal/login?email=${encodeURIComponent(email)}`;
}

/**
 * The auth user for an address, made when there is none yet. Portal members never get a password:
 * they sign in with an emailed code. Returns null for an admin account (never given portal access).
 */
export async function ensurePortalUser(email: string): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const service = getServiceClient();
  const found = await service.rpc("portal_auth_user_id", { p_email: email });
  if (found.error) {
    console.error("Could not look up the portal user", found.error);
    return { ok: false, error: "Could not set up the sign-in for this email. Please try again." };
  }
  let userId = typeof found.data === "string" ? found.data : null;

  if (userId) {
    const admin = await service.from("admins").select("user_id").eq("user_id", userId).maybeSingle();
    if (admin.error) return { ok: false, error: "Could not check this email. Please try again." };
    if (admin.data) return { ok: false, error: ADMIN_EMAIL_MESSAGE };
    return { ok: true, userId };
  }

  const created = await service.auth.admin.createUser({ email, email_confirm: true, user_metadata: { portal: true } });
  if (created.error || !created.data.user) {
    console.error("Could not create the portal user", created.error);
    return { ok: false, error: "Could not set up the sign-in for this email. Please try again." };
  }
  userId = created.data.user.id;
  return { ok: true, userId };
}

/** Emails the invitation with the sign-in link. Throws when the email cannot be sent. */
export async function sendPortalInvite(to: { email: string; name: string }, company: string, role: PortalRole): Promise<void> {
  const link = portalLoginUrl(to.email);
  const hello = to.name.trim() ? `Dear ${to.name.trim()},` : "Hello,";
  const roleLabel = PORTAL_ROLE_LABELS[role];
  await createMailer().send({
    to: to.email,
    subject: `Your TerraTechBharat buyer portal access for ${company}`,
    text: [
      hello,
      "",
      `You now have access to the TerraTechBharat buyer portal for ${company} (role: ${roleLabel}).`,
      "In the portal you can see the quotations we send you, ask for new quotes and keep your company and delivery details up to date.",
      "",
      `Sign in here: ${link}`,
      "There is no password: we email you a 6-digit code each time you sign in.",
      "",
      "TerraTechBharat",
    ].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.6;max-width:560px">
<p>${escapeHtml(hello)}</p>
<p>You now have access to the TerraTechBharat buyer portal for <strong>${escapeHtml(company)}</strong> (role: ${roleLabel}).</p>
<p>In the portal you can see the quotations we send you, ask for new quotes and keep your company and delivery details up to date.</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#D97A3A;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:6px;display:inline-block">Sign in to the portal</a></p>
<p style="color:#475569">There is no password: we email you a 6-digit code each time you sign in.</p>
<p>TerraTechBharat</p>
</div>`,
  });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The company name of a buyer, read with the admin's session. */
export async function buyerCompany(supabase: SupabaseClient, buyerId: string): Promise<string | null> {
  const { data } = await supabase.from("wholesale_buyers").select("company").eq("id", buyerId).maybeSingle();
  return (data as { company?: string } | null)?.company ?? null;
}
