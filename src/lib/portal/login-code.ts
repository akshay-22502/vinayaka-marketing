import "server-only";
import { createHash } from "node:crypto";
import { maskEmail, newCode } from "@/lib/admin/login-code";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";

// Portal sign-in: the member types their email, gets a 6-digit code there, and types it in. Only
// addresses with portal access (a portal_members row that is not removed) get a code; the form says
// the same thing either way, so it never tells a stranger which addresses have access.

/** How long a code may be used. */
export const PORTAL_CODE_TTL_SECONDS = 15 * 60;

/** What is stored instead of the code: sha256 of "<email>:<code>", as hex. */
export function hashPortalCode(email: string, code: string): string {
  return createHash("sha256").update(`portal:${email}:${code}`).digest("hex");
}

/** Whether the address may sign in to the portal (has at least one live membership). */
export async function hasPortalAccess(email: string): Promise<boolean> {
  const { count, error } = await getServiceClient()
    .from("portal_members")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .neq("status", "removed");
  if (error) throw new Error(`Could not check portal access: ${error.message}`);
  return (count ?? 0) > 0;
}

export type SendPortalCodeResult = { ok: true; maskedTo: string } | { ok: false; error: string };

/** Makes a new code for the address (retiring older ones) and emails it there. */
export async function sendPortalCode(email: string): Promise<SendPortalCodeResult> {
  const code = newCode();
  const stored = await getServiceClient().rpc("create_portal_login_code", {
    p_email: email,
    p_code_hash: hashPortalCode(email, code),
    p_ttl_seconds: PORTAL_CODE_TTL_SECONDS,
  });
  if (stored.error) {
    console.error("Could not store the portal sign-in code", stored.error);
    return { ok: false, error: "We could not make a sign-in code just now. Please try again." };
  }

  const minutes = PORTAL_CODE_TTL_SECONDS / 60;
  try {
    await createMailer().send({
      to: email,
      subject: `${code} is your TerraTechBharat sign-in code`,
      text: [
        `Your TerraTechBharat buyer portal sign-in code is ${code}`,
        "",
        `It works for ${minutes} minutes. If you did not ask for it, you can ignore this email.`,
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p>Your TerraTechBharat buyer portal sign-in code is</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#253F70;margin:8px 0 16px">${code}</p>
<p>It works for ${minutes} minutes. If you did not ask for it, you can ignore this email.</p>
</div>`,
    });
  } catch (error) {
    console.error("Could not email the portal sign-in code", error);
    return { ok: false, error: "We could not email the sign-in code. Please try again in a minute." };
  }
  return { ok: true, maskedTo: maskEmail(email) };
}

export type CheckPortalCodeOutcome = "ok" | "wrong" | "too_many" | "expired" | "error";

/** Checks a typed code for the address. */
export async function checkPortalCode(email: string, code: string): Promise<CheckPortalCodeOutcome> {
  const { data, error } = await getServiceClient().rpc("verify_portal_login_code", {
    p_email: email,
    p_code_hash: hashPortalCode(email, code),
  });
  if (error) {
    console.error("Could not check the portal sign-in code", error);
    return "error";
  }
  return data === "ok" || data === "wrong" || data === "too_many" || data === "expired" ? data : "error";
}
