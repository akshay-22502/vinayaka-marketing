"use server";

import { checkExportCode, currentSessionId, sendExportCode } from "@/lib/admin/export-code";
import { describeExport, safeExportNext } from "@/lib/admin/export-code-paths";
import { cleanCode } from "@/lib/admin/login-code";
import { hitRateLimits, LIMITS, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { requireAdmin } from "@/lib/admin/require-admin";

/** What the export code form shows. `unlocked` means the download may start now. */
export type ExportCodeState = { error?: string; notice?: string; sent?: boolean; unlocked?: boolean } | null;

const MESSAGES = {
  wrong: "That code is not right. Check the latest export code email and try again.",
  tooMany: "Too many wrong codes. Tap \"Email me a new code\" and use the new one.",
  expired: "This code has expired or was replaced by a newer one. Tap \"Email me a new code\".",
  failed: "We could not check the code just now. Please try again.",
  format: "Type the 6-digit code from the email.",
  badLink: "This download link is not valid. Go back to the list and tap Excel or PDF again.",
  noSession: "Your session could not be read. Please sign out and sign in again.",
} as const;

async function adminSession() {
  const { userId, supabase } = await requireAdmin();
  const { data } = await supabase.auth.getUser();
  return { userId, email: data.user?.email ?? "", sessionId: await currentSessionId(supabase) };
}

/** Emails a code for this download (an older unused code stops working). */
export async function sendExportCodeAction(_previous: ExportCodeState, formData: FormData): Promise<ExportCodeState> {
  const { userId, email, sessionId } = await adminSession();
  const next = safeExportNext(formData.get("next"));
  if (!next) return { error: MESSAGES.badLink };
  if (!sessionId) return { error: MESSAGES.noSession };
  const allowed = await hitRateLimits([
    [`export-code-send:${userId}`, LIMITS.exportCodeSendsPerUser],
    [`export-code-send-day:${userId}`, LIMITS.exportCodeSendsPerUserDaily],
  ]);
  if (!allowed) return { error: RATE_LIMITED_MESSAGE, sent: true };
  const sent = await sendExportCode(userId, sessionId, email, describeExport(next));
  return sent.ok ? { notice: `We emailed a 6-digit code to ${sent.maskedTo}. It works for 10 minutes.`, sent: true } : { error: sent.error };
}

/** Checks the typed code; when right, downloads are open for this session for a few minutes. */
export async function verifyExportCodeAction(_previous: ExportCodeState, formData: FormData): Promise<ExportCodeState> {
  const { userId, sessionId } = await adminSession();
  if (!sessionId) return { error: MESSAGES.noSession, sent: true };
  const code = cleanCode(formData.get("code"));
  if (!code) return { error: MESSAGES.format, sent: true };
  if (!(await hitRateLimits([[`export-code-check:${userId}`, LIMITS.exportCodeChecksPerUser]]))) return { error: RATE_LIMITED_MESSAGE, sent: true };

  const outcome = await checkExportCode(userId, sessionId, code);
  if (outcome === "ok") return { unlocked: true, sent: true };
  const error = outcome === "wrong" ? MESSAGES.wrong : outcome === "too_many" ? MESSAGES.tooMany : outcome === "expired" ? MESSAGES.expired : MESSAGES.failed;
  return { error, sent: true };
}
