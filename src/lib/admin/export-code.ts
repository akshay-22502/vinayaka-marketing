import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";
import { exportCodeHref } from "./export-code-paths";
import { maskEmail, newCode, sessionIdFromToken, type CheckCodeOutcome, type SendCodeResult } from "./login-code";

// A fresh emailed code before any data export (Excel/PDF of Admin > Buyers or Suppliers). Sent
// to the same address as the sign-in code, bound to the same Supabase session. A right code
// unlocks exports for that session for EXPORT_UNLOCK_MINUTES. The database half is in the
// migration 20261209000006_admin_export_codes.sql.

/** How long an emailed export code may be used. */
export const EXPORT_CODE_TTL_SECONDS = 10 * 60;
/** How long downloads stay open after a right code, in that session only. */
export const EXPORT_UNLOCK_MINUTES = 10;

/** What is stored instead of the code: sha256 of "export:<session id>:<code>", so a sign-in code hash never matches. */
export function exportCodeHash(sessionId: string, code: string): string {
  return createHash("sha256").update(`export:${sessionId}:${code}`).digest("hex");
}

/** The session id of the client's session. Call only after requireAdmin(), which has verified the token. */
export async function currentSessionId(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return sessionIdFromToken(data.session?.access_token);
}

/** Whether this session may download data now. Fails closed: an error means "no". */
export async function exportUnlocked(userId: string, sessionId: string | null): Promise<boolean> {
  if (!sessionId) return false;
  const { data, error } = await getServiceClient().rpc("admin_export_unlocked", { p_user_id: userId, p_session_id: sessionId });
  if (error) {
    console.error("Could not check the export unlock", error);
    return false;
  }
  return data === true;
}

/**
 * For an export route, after requireAdmin(): null when the download may go ahead, otherwise a
 * redirect to the code page that comes back to this same address.
 */
export async function exportGate(request: Request, userId: string, supabase: SupabaseClient): Promise<Response | null> {
  if (await exportUnlocked(userId, await currentSessionId(supabase))) return null;
  const url = new URL(request.url);
  return new Response(null, {
    status: 303,
    headers: { Location: exportCodeHref(`${url.pathname}${url.search}`), "Cache-Control": "no-store" },
  });
}

/** Makes a new export code for the session (retiring older ones) and emails it. */
export async function sendExportCode(userId: string, sessionId: string, accountEmail: string, what: string): Promise<SendCodeResult> {
  const service = getServiceClient();
  const settings = await service.from("admin_security").select("login_code_email").maybeSingle();
  const to = (settings.data as { login_code_email?: string } | null)?.login_code_email?.trim();
  if (settings.error || !to) {
    console.error("No address for export codes", settings.error);
    return { ok: false, error: "Codes are not set up (no address for them). See README: Admin sign-in codes." };
  }

  const code = newCode();
  const stored = await service.rpc("create_admin_export_code", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_code_hash: exportCodeHash(sessionId, code),
    p_ttl_seconds: EXPORT_CODE_TTL_SECONDS,
  });
  if (stored.error) {
    console.error("Could not store the export code", stored.error);
    return { ok: false, error: "We could not make a code just now. Please try again." };
  }

  const minutes = EXPORT_CODE_TTL_SECONDS / 60;
  const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  try {
    await createMailer().send({
      to,
      subject: `${code} is your TerraTechBharat data export code`,
      text: [
        `Your data export code is ${code}`,
        "",
        `Asked for: download the ${what}`,
        `It works for ${minutes} minutes, only in the browser that asked for it.`,
        `Account: ${accountEmail}`,
        `Time: ${when} (India time)`,
        "",
        "If this was not you, someone is signed in to the admin panel: change the admin password in Supabase (Authentication > Users) now.",
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p>Your TerraTechBharat data export code is</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#253F70;margin:8px 0 16px">${code}</p>
<p>Asked for: download the ${escapeHtml(what)}.<br>It works for ${minutes} minutes, only in the browser that asked for it.</p>
<p style="color:#475569">Account: ${escapeHtml(accountEmail)}<br>Time: ${when} (India time)</p>
<p style="color:#b91c1c">If this was not you, someone is signed in to the admin panel: change the admin password in Supabase (Authentication &gt; Users) now.</p>
</div>`,
    });
  } catch (error) {
    console.error("Could not email the export code", error);
    return { ok: false, error: "We could not email the code. Please try again in a minute." };
  }
  return { ok: true, maskedTo: maskEmail(to) };
}

/** Checks a typed export code; on "ok" this session may download for EXPORT_UNLOCK_MINUTES. */
export async function checkExportCode(userId: string, sessionId: string, code: string): Promise<CheckCodeOutcome> {
  const { data, error } = await getServiceClient().rpc("verify_admin_export_code", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_code_hash: exportCodeHash(sessionId, code),
    p_unlock_minutes: EXPORT_UNLOCK_MINUTES,
  });
  if (error) {
    console.error("Could not check the export code", error);
    return "error";
  }
  return data === "ok" || data === "wrong" || data === "too_many" || data === "expired" ? data : "error";
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
