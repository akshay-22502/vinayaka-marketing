import "server-only";
import { createHash, randomInt } from "node:crypto";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";

// The emailed sign-in code: the second step after the password. The code goes to one fixed
// address (admin_security.login_code_email in the database), whoever is signing in. It is bound
// to the Supabase session that entered the password; once typed in, that session is recorded in
// admin_verified_sessions and is_admin() lets it in. See the migration
// 20261201000001_admin_login_codes_and_limits.sql.

/** How long a code may be used. */
export const CODE_TTL_SECONDS = 10 * 60;
/** How long a session stays verified (the 1-hour idle sign-out usually ends it sooner). */
export const VERIFIED_SESSION_HOURS = 12;

/** A 6-digit code, from a secure random source. */
export function newCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** What is stored instead of the code: sha256 of "<session id>:<code>", as hex. */
export function hashCode(sessionId: string, code: string): string {
  return createHash("sha256").update(`${sessionId}:${code}`).digest("hex");
}

/** Digits only, as typed (spaces and dashes dropped); null unless exactly 6 digits remain. */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The session id inside a Supabase access token, or null. The token must already have been
 * verified (by `auth.getUser()`); this only reads it. The database checks the same claim from
 * the verified JWT, so a forged value here could only fail.
 */
export function sessionIdFromToken(accessToken: string | undefined): string | null {
  const payload = accessToken?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { session_id?: unknown };
    return typeof claims.session_id === "string" && UUID.test(claims.session_id) ? claims.session_id : null;
  } catch {
    return null;
  }
}

/** Hides most of an address for the screen: akshay@example.com becomes ak••••@example.com. */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 2)}${"•".repeat(Math.max(name.length - 2, 2))}@${domain}`;
}

export type SendCodeResult = { ok: true; maskedTo: string } | { ok: false; error: string };

/** Makes a new code for the session (retiring older ones) and emails it. */
export async function sendLoginCode(userId: string, sessionId: string, accountEmail: string): Promise<SendCodeResult> {
  const service = getServiceClient();
  const settings = await service.from("admin_security").select("login_code_email").maybeSingle();
  const to = (settings.data as { login_code_email?: string } | null)?.login_code_email?.trim();
  if (settings.error || !to) {
    console.error("No address for sign-in codes", settings.error);
    return { ok: false, error: "Sign-in codes are not set up. See README: Admin sign-in codes." };
  }

  const code = newCode();
  const stored = await service.rpc("create_admin_login_code", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_code_hash: hashCode(sessionId, code),
    p_ttl_seconds: CODE_TTL_SECONDS,
  });
  if (stored.error) {
    console.error("Could not store the sign-in code", stored.error);
    return { ok: false, error: "We could not make a sign-in code just now. Please try again." };
  }

  const minutes = CODE_TTL_SECONDS / 60;
  const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  try {
    await createMailer().send({
      to,
      subject: `${code} is your TerraTechBharat admin sign-in code`,
      text: [
        `Your sign-in code is ${code}`,
        "",
        `It works for ${minutes} minutes, only in the browser where the password was just entered.`,
        `Account: ${accountEmail}`,
        `Time: ${when} (India time)`,
        "",
        "If this was not you, someone knows the admin password: change it in Supabase (Authentication > Users) now.",
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p>Your TerraTechBharat admin sign-in code is</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#253F70;margin:8px 0 16px">${code}</p>
<p>It works for ${minutes} minutes, only in the browser where the password was just entered.</p>
<p style="color:#475569">Account: ${escapeHtml(accountEmail)}<br>Time: ${when} (India time)</p>
<p style="color:#b91c1c">If this was not you, someone knows the admin password: change it in Supabase (Authentication &gt; Users) now.</p>
</div>`,
    });
  } catch (error) {
    console.error("Could not email the sign-in code", error);
    return { ok: false, error: "We could not email the sign-in code. Please try again in a minute." };
  }
  return { ok: true, maskedTo: maskEmail(to) };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type CheckCodeOutcome = "ok" | "wrong" | "too_many" | "expired" | "error";

/** Checks a typed code for the session; on "ok" the session is now an admin session. */
export async function checkLoginCode(userId: string, sessionId: string, code: string): Promise<CheckCodeOutcome> {
  const { data, error } = await getServiceClient().rpc("verify_admin_login_code", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_code_hash: hashCode(sessionId, code),
    p_session_hours: VERIFIED_SESSION_HOURS,
  });
  if (error) {
    console.error("Could not check the sign-in code", error);
    return "error";
  }
  return data === "ok" || data === "wrong" || data === "too_many" || data === "expired" ? data : "error";
}

/** Forgets that a session entered its code (on sign-out). Errors are only logged. */
export async function forgetVerifiedSession(sessionId: string | null): Promise<void> {
  if (!sessionId) return;
  try {
    const { error } = await getServiceClient().from("admin_verified_sessions").delete().eq("session_id", sessionId);
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error("Could not forget the verified session", error);
  }
}
