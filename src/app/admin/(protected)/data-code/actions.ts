"use server";

import { checkDataCode, currentSessionId, sendDataCode } from "@/lib/admin/data-code";
import { safeDataTarget } from "@/lib/admin/data-code-paths";
import { cleanCode } from "@/lib/admin/login-code";
import { hitRateLimits, LIMITS, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { requireAdmin } from "@/lib/admin/require-admin";

/** What the code form shows. `unlocked` means the page may open (or the download start) now. */
export type DataCodeState = { error?: string; notice?: string; sent?: boolean; unlocked?: boolean } | null;

const MESSAGES = {
  wrong: "That code is not right. Check the latest code email and try again.",
  tooMany: "Too many wrong codes. Tap \"Email me a new code\" and use the new one.",
  expired: "This code has expired or was replaced by a newer one. Tap \"Email me a new code\".",
  failed: "We could not check the code just now. Please try again.",
  format: "Type the 6-digit code from the email.",
  badLink: "This link is not valid. Open the list from the menu again.",
  noSession: "Your session could not be read. Please sign out and sign in again.",
} as const;

async function adminSession() {
  const { userId, supabase } = await requireAdmin();
  const { data } = await supabase.auth.getUser();
  return { userId, email: data.user?.email ?? "", sessionId: await currentSessionId(supabase) };
}

/** Emails a code for this list or download (an older unused code for the same thing stops working). */
export async function sendDataCodeAction(_previous: DataCodeState, formData: FormData): Promise<DataCodeState> {
  const { userId, email, sessionId } = await adminSession();
  const target = safeDataTarget(formData.get("next"));
  if (!target) return { error: MESSAGES.badLink };
  if (!sessionId) return { error: MESSAGES.noSession };
  const allowed = await hitRateLimits([
    [`data-code-send:${userId}`, LIMITS.dataCodeSendsPerUser],
    [`data-code-send-day:${userId}`, LIMITS.dataCodeSendsPerUserDaily],
  ]);
  if (!allowed) return { error: RATE_LIMITED_MESSAGE, sent: true };
  const sent = await sendDataCode(userId, sessionId, email, target.purpose, target.what);
  return sent.ok ? { notice: `We emailed a 6-digit code to ${sent.maskedTo}. It works for 10 minutes.`, sent: true } : { error: sent.error };
}

/** Checks the typed code; when right, the list or downloads are open for this session for a while. */
export async function verifyDataCodeAction(_previous: DataCodeState, formData: FormData): Promise<DataCodeState> {
  const { userId, sessionId } = await adminSession();
  const target = safeDataTarget(formData.get("next"));
  if (!target) return { error: MESSAGES.badLink };
  if (!sessionId) return { error: MESSAGES.noSession, sent: true };
  const code = cleanCode(formData.get("code"));
  if (!code) return { error: MESSAGES.format, sent: true };
  if (!(await hitRateLimits([[`data-code-check:${userId}`, LIMITS.dataCodeChecksPerUser]]))) return { error: RATE_LIMITED_MESSAGE, sent: true };

  const outcome = await checkDataCode(userId, sessionId, target.purpose, code);
  if (outcome === "ok") return { unlocked: true, sent: true };
  const error = outcome === "wrong" ? MESSAGES.wrong : outcome === "too_many" ? MESSAGES.tooMany : outcome === "expired" ? MESSAGES.expired : MESSAGES.failed;
  return { error, sent: true };
}
