import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";
import { dataCodeHref, type DataPurpose } from "./data-code-paths";
import { maskEmail, newCode, sessionIdFromToken, type CheckCodeOutcome, type SendCodeResult } from "./login-code";

// A fresh emailed code before bulk data: opening Admin > Suppliers ('lists'; the Buyers list has none since 2026-12-10), and any
// Excel/PDF download of them ('export'). Sent to the same address as the sign-in code, bound to
// the same Supabase session. The database half is in the migration
// 20261209000006_admin_data_codes.sql.

/** How long an emailed code may be used. */
export const DATA_CODE_TTL_SECONDS = 10 * 60;
/**
 * How long a right code keeps its purpose open in that session. Exports: a fixed 10 minutes.
 * Lists: 30 minutes after the last time a list was opened (each list view moves it on).
 */
export const UNLOCK_MINUTES: Record<DataPurpose, number> = { export: 10, lists: 30 };

/** What is stored instead of the code: sha256 of "<purpose>:<session id>:<code>", so a sign-in code hash never matches. */
export function dataCodeHash(purpose: DataPurpose, sessionId: string, code: string): string {
  return createHash("sha256").update(`${purpose}:${sessionId}:${code}`).digest("hex");
}

/** The session id of the client's session. Call only after requireAdmin(), which has verified the token. */
export async function currentSessionId(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return sessionIdFromToken(data.session?.access_token);
}

/** Whether this session may see/download the data now (lists: and keeps them open). Fails closed. */
export async function dataUnlocked(userId: string, sessionId: string | null, purpose: DataPurpose, extend = false): Promise<boolean> {
  if (!sessionId) return false;
  const { data, error } = await getServiceClient().rpc("admin_data_unlocked", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_purpose: purpose,
    p_extend_minutes: extend ? UNLOCK_MINUTES[purpose] : 0,
  });
  if (error) {
    console.error("Could not check the data unlock", error);
    return false;
  }
  return data === true;
}

/**
 * For an export route, after requireAdmin(): null when the download may go ahead, otherwise a
 * redirect to the code page that comes back to this same address.
 */
export async function exportGate(request: Request, userId: string, supabase: SupabaseClient): Promise<Response | null> {
  if (await dataUnlocked(userId, await currentSessionId(supabase), "export")) return null;
  const url = new URL(request.url);
  return new Response(null, {
    status: 303,
    headers: { Location: dataCodeHref(`${url.pathname}${url.search}`), "Cache-Control": "no-store" },
  });
}

/** For a list page, after requireAdmin(): sends the admin to the code page unless the lists are open. */
export async function requireListsUnlocked(userId: string, supabase: SupabaseClient, href: string): Promise<void> {
  if (await dataUnlocked(userId, await currentSessionId(supabase), "lists", true)) return;
  redirect(dataCodeHref(href));
}

/** Makes a new code for the session and purpose (retiring older ones) and emails it. */
export async function sendDataCode(userId: string, sessionId: string, accountEmail: string, purpose: DataPurpose, what: string): Promise<SendCodeResult> {
  const service = getServiceClient();
  const settings = await service.from("admin_security").select("login_code_email").maybeSingle();
  const to = (settings.data as { login_code_email?: string } | null)?.login_code_email?.trim();
  if (settings.error || !to) {
    console.error("No address for data codes", settings.error);
    return { ok: false, error: "Codes are not set up (no address for them). See README: Admin sign-in codes." };
  }

  const code = newCode();
  const stored = await service.rpc("create_admin_data_code", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_purpose: purpose,
    p_code_hash: dataCodeHash(purpose, sessionId, code),
    p_ttl_seconds: DATA_CODE_TTL_SECONDS,
  });
  if (stored.error) {
    console.error("Could not store the data code", stored.error);
    return { ok: false, error: "We could not make a code just now. Please try again." };
  }

  const minutes = DATA_CODE_TTL_SECONDS / 60;
  const asked = purpose === "export" ? `download the ${what}` : `open the ${what}`;
  const label = purpose === "export" ? "data export" : "list access";
  const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  try {
    await createMailer().send({
      to,
      subject: `${code} is your TerraTechBharat ${label} code`,
      text: [
        `Your ${label} code is ${code}`,
        "",
        `Asked for: ${asked}`,
        `It works for ${minutes} minutes, only in the browser that asked for it.`,
        `Account: ${accountEmail}`,
        `Time: ${when} (India time)`,
        "",
        "If this was not you, someone is signed in to the admin panel: change the admin password in Supabase (Authentication > Users) now.",
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p>Your TerraTechBharat ${label} code is</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#253F70;margin:8px 0 16px">${code}</p>
<p>Asked for: ${escapeHtml(asked)}.<br>It works for ${minutes} minutes, only in the browser that asked for it.</p>
<p style="color:#475569">Account: ${escapeHtml(accountEmail)}<br>Time: ${when} (India time)</p>
<p style="color:#b91c1c">If this was not you, someone is signed in to the admin panel: change the admin password in Supabase (Authentication &gt; Users) now.</p>
</div>`,
    });
  } catch (error) {
    console.error("Could not email the data code", error);
    return { ok: false, error: "We could not email the code. Please try again in a minute." };
  }
  return { ok: true, maskedTo: maskEmail(to) };
}

/** Checks a typed code; on "ok" the purpose is open in this session for UNLOCK_MINUTES. */
export async function checkDataCode(userId: string, sessionId: string, purpose: DataPurpose, code: string): Promise<CheckCodeOutcome> {
  const { data, error } = await getServiceClient().rpc("verify_admin_data_code", {
    p_user_id: userId,
    p_session_id: sessionId,
    p_purpose: purpose,
    p_code_hash: dataCodeHash(purpose, sessionId, code),
    p_unlock_minutes: UNLOCK_MINUTES[purpose],
  });
  if (error) {
    console.error("Could not check the data code", error);
    return "error";
  }
  return data === "ok" || data === "wrong" || data === "too_many" || data === "expired" ? data : "error";
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
