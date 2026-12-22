import "server-only";
import { createHash, randomInt } from "node:crypto";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";
import { codeAddressFor } from "./code-address";
import { findTeamMember, requestOrigin } from "./login-log";

// The emailed sign-in code: the second step after the password. The code goes to the team
// member's own code address (admins.code_email) when the super admin set one, otherwise to the
// main address (admin_security.login_code_email); see code-address.ts. It is bound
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
  const address = await codeAddressFor(userId);
  if (!address) {
    console.error("No address for sign-in codes");
    return { ok: false, error: "Sign-in codes are not set up. See README: Admin sign-in codes." };
  }
  const { to } = address;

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
  // A team member's code goes to their own code address when one is set; otherwise it comes to the
  // main address, so say whose sign-in it is: Akshay passes it on only if he expects them now.
  const [member, origin] = await Promise.all([findTeamMember({ userId }), requestOrigin()]);
  const content = loginCodeEmail({
    code,
    minutes,
    when,
    accountEmail,
    name: member?.name ?? "",
    roleName: member?.roleName ?? null,
    teamMember: !address.own && member !== null && !(await isSuperAdminAccount(userId)),
    ip: origin.ip,
    device: origin.device,
  });
  try {
    await createMailer().send({ to, ...content });
  } catch (error) {
    console.error("Could not email the sign-in code", error);
    return { ok: false, error: "We could not email the sign-in code. Please try again in a minute." };
  }
  return { ok: true, maskedTo: maskEmail(to) };
}

async function isSuperAdminAccount(userId: string): Promise<boolean> {
  const { data } = await getServiceClient().from("admins").select("is_super").eq("user_id", userId).maybeSingle();
  return (data as { is_super?: boolean } | null)?.is_super === true;
}

/** The sign-in code email: whose sign-in it is, when, from which device. */
export function loginCodeEmail(input: {
  code: string;
  minutes: number;
  when: string;
  accountEmail: string;
  name: string;
  roleName: string | null;
  teamMember: boolean;
  ip: string;
  device: string;
}): { subject: string; text: string; html: string } {
  const who = input.name || input.accountEmail;
  const subject = input.teamMember
    ? `${input.code}: ${who} is signing in to the TerraTechBharat admin`
    : `${input.code} is your TerraTechBharat admin sign-in code`;
  const details = [
    input.teamMember ? `Team member: ${who}${input.roleName ? ` (${input.roleName})` : ""}` : null,
    `Account: ${input.accountEmail}`,
    `Time: ${input.when} (India time)`,
    input.device ? `Device: ${input.device}` : null,
    input.ip ? `IP address: ${input.ip}` : null,
  ].filter((line): line is string => line !== null);
  const intro = input.teamMember
    ? `${who} has entered their password. If you expect them to be signing in now, send them this code:`
    : "Your TerraTechBharat admin sign-in code is";
  const warning = input.teamMember
    ? `If you do not expect ${who} to sign in now, do not send the code. You can turn them off in Admin > Team members.`
    : "If this was not you, someone knows the admin password: change it in Supabase (Authentication > Users) now.";
  const text = [
    input.teamMember ? intro : `Your sign-in code is ${input.code}`,
    ...(input.teamMember ? ["", input.code] : []),
    "",
    `It works for ${input.minutes} minutes, only in the browser where the password was just entered.`,
    ...details,
    "",
    warning,
  ].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p>${escapeHtml(intro)}</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#253F70;margin:8px 0 16px">${input.code}</p>
<p>It works for ${input.minutes} minutes, only in the browser where the password was just entered.</p>
<p style="color:#475569">${details.map(escapeHtml).join("<br>")}</p>
<p style="color:#b91c1c">${escapeHtml(warning)}</p>
</div>`;
  return { subject, text, html };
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
