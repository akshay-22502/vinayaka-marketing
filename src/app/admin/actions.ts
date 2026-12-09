"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ACTIVITY_COOKIE, activityCookieOptions } from "@/lib/admin/idle";
import { checkLoginCode, cleanCode, forgetVerifiedSession, sendLoginCode, sessionIdFromToken } from "@/lib/admin/login-code";
import { findTeamMember, logSignIn } from "@/lib/admin/login-log";
import { CHECK_FAILED_MESSAGE } from "@/lib/admin/login-state";
import { hitRateLimits, LIMITS, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { isAdmin, isAdminAccount, LOGIN_PATH, NOT_ADMIN_PATH, requireAdmin, VERIFY_PATH } from "@/lib/admin/require-admin";
import { clientIp, hashIp } from "@/lib/quote/ip";
import { supabaseCookieOptions } from "@/lib/supabase/config";
import { getServerClient } from "@/lib/supabase/server";

/** What the login form shows after a failed attempt. */
export type SignInState = { error: string } | null;

// One message for every credential problem (no such user, wrong password, unconfirmed or
// banned account), so the form never tells a stranger which emails have accounts.
const WRONG_CREDENTIALS = "Incorrect email or password";
const TOO_MANY_ATTEMPTS = "Too many sign-in attempts. Please wait a few minutes and try again.";
const UNAVAILABLE = "We could not reach the sign-in service. Please try again.";

/**
 * Signs in with email and password. On success it sets the session cookies and goes to the
 * dashboard; a user who is not an admin is signed straight out again and sent back to the
 * login page with the reason. Anything else returns an error for the form to show.
 */
export async function signIn(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return { error: WRONG_CREDENTIALS };
  }

  // Our own limits, before Supabase is asked (Supabase Auth has its own, per IP, as well).
  const network = hashIp(clientIp(await headers()), process.env.IP_HASH_SALT ?? "login");
  const allowed = await hitRateLimits([
    [`login-ip:${network}`, LIMITS.loginPerIp],
    [`login-email:${email.trim().toLowerCase()}`, LIMITS.loginPerEmail],
  ]);
  if (!allowed) return { error: TOO_MANY_ATTEMPTS };

  const supabase = await getServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) {
    // Only outcomes that say nothing about the account get their own text.
    if (error?.status === 429) return { error: TOO_MANY_ATTEMPTS };
    if (error?.name === "AuthRetryableFetchError") return { error: UNAVAILABLE };
    // Wrong passwords for team members' accounts go in the sign-in log (other emails do not).
    const member = await findTeamMember({ email: email.trim() });
    if (member) await logSignIn("password_wrong", { userId: member.userId, email: member.email, name: member.name });
    return { error: WRONG_CREDENTIALS };
  }

  let admin: boolean;
  let account: boolean;
  try {
    admin = await isAdmin(supabase);
    account = admin || (await isAdminAccount(supabase));
  } catch (checkError) {
    // The password was right but we cannot tell whether this is an admin. Do not leave a session
    // behind; let the person try again from the form, not from an error page.
    console.error("Could not check admin access after sign-in", checkError);
    await supabase.auth.signOut().catch(() => undefined);
    return { error: CHECK_FAILED_MESSAGE };
  }

  if (!account) {
    const member = await findTeamMember({ userId: data.user.id });
    if (member && !member.active) await logSignIn("turned_off", { userId: member.userId, email: member.email, name: member.name });
    await supabase.auth.signOut();
    redirect(NOT_ADMIN_PATH);
  }
  // Start the idle clock now. An old time left over from an earlier session would otherwise
  // sign this new one straight out again.
  (await cookies()).set(ACTIVITY_COOKIE, String(Date.now()), activityCookieOptions(supabaseCookieOptions().secure));
  if (admin) {
    await logSignIn("code_ok", { userId: data.user.id, email: data.user.email });
    redirect("/admin");
  }
  await logSignIn("password_ok", { userId: data.user.id, email: data.user.email });

  // The password was right; now the emailed code. (When codes are off, is_admin() was already true.)
  const sessionId = sessionIdFromToken(data.session?.access_token);
  if (!sessionId) {
    await supabase.auth.signOut().catch(() => undefined);
    return { error: CHECK_FAILED_MESSAGE };
  }
  const sent = await sendCodeLimited(data.user.id, sessionId, data.user.email ?? "");
  redirect(sent.ok ? `${VERIFY_PATH}?sent=1` : `${VERIFY_PATH}?error=${sent.reason}`);
}

/** What the code form shows after an attempt. */
export type CodeState = { error?: string; notice?: string } | null;

const CODE_MESSAGES = {
  wrong: "That code is not right. Check the latest email and try again.",
  tooMany: "Too many wrong codes. Tap \"Email me a new code\" and use the new one.",
  expired: "This code has expired or was replaced by a newer one. Tap \"Email me a new code\".",
  failed: "We could not check the code just now. Please try again.",
  format: "Type the 6-digit code from the email.",
} as const;

async function sendCodeLimited(
  userId: string,
  sessionId: string,
  accountEmail: string,
): Promise<{ ok: true; maskedTo: string } | { ok: false; reason: "limit" | "send"; message: string }> {
  const allowed = await hitRateLimits([
    [`code-send:${userId}`, LIMITS.codeSendsPerUser],
    [`code-send-day:${userId}`, LIMITS.codeSendsPerUserDaily],
  ]);
  if (!allowed) return { ok: false, reason: "limit", message: RATE_LIMITED_MESSAGE };
  const sent = await sendLoginCode(userId, sessionId, accountEmail);
  if (sent.ok) await logSignIn("code_sent", { userId, email: accountEmail });
  return sent.ok ? sent : { ok: false, reason: "send", message: sent.error };
}

/**
 * The signed-in admin account behind this request and its session id, for the code step.
 * Anyone else is sent away: no session to the login page, a verified admin to the dashboard.
 */
async function pendingAdmin() {
  const supabase = await getServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(LOGIN_PATH);
  if (await isAdmin(supabase)) redirect("/admin");
  if (!(await isAdminAccount(supabase))) {
    await supabase.auth.signOut();
    redirect(NOT_ADMIN_PATH);
  }
  // getUser() above has verified the token; this only reads its session id.
  const { data: session } = await supabase.auth.getSession();
  const sessionId = sessionIdFromToken(session.session?.access_token);
  if (!sessionId) redirect(LOGIN_PATH);
  return { supabase, user: data.user, sessionId };
}

/** Checks the emailed code; when it is right, this session becomes an admin session. */
export async function verifyLoginCode(_previous: CodeState, formData: FormData): Promise<CodeState> {
  const { user, sessionId } = await pendingAdmin();
  const code = cleanCode(formData.get("code"));
  if (!code) return { error: CODE_MESSAGES.format };
  if (!(await hitRateLimits([[`code-check:${user.id}`, LIMITS.codeChecksPerUser]]))) return { error: RATE_LIMITED_MESSAGE };

  const outcome = await checkLoginCode(user.id, sessionId, code);
  if (outcome === "wrong" || outcome === "too_many") {
    await logSignIn(outcome === "wrong" ? "code_wrong" : "code_locked", { userId: user.id, email: user.email });
  }
  if (outcome === "wrong") return { error: CODE_MESSAGES.wrong };
  if (outcome === "too_many") return { error: CODE_MESSAGES.tooMany };
  if (outcome === "expired") return { error: CODE_MESSAGES.expired };
  if (outcome !== "ok") return { error: CODE_MESSAGES.failed };

  await logSignIn("code_ok", { userId: user.id, email: user.email });
  (await cookies()).set(ACTIVITY_COOKIE, String(Date.now()), activityCookieOptions(supabaseCookieOptions().secure));
  redirect("/admin");
}

/** Emails a new code (the older one stops working). */
export async function resendLoginCode(): Promise<CodeState> {
  const { user, sessionId } = await pendingAdmin();
  const sent = await sendCodeLimited(user.id, sessionId, user.email ?? "");
  return sent.ok ? { notice: `A new code was emailed to ${sent.maskedTo}.` } : { error: sent.message };
}

/** Ends the session (on the server too) and returns to the login page. */
export async function signOut(): Promise<void> {
  const supabase = await getServerClient();
  const [{ data }, { data: who }] = await Promise.all([supabase.auth.getSession(), supabase.auth.getUser()]);
  if (who.user) await logSignIn("signed_out", { userId: who.user.id, email: who.user.email });
  await forgetVerifiedSession(sessionIdFromToken(data.session?.access_token));
  await supabase.auth.signOut();
  redirect(LOGIN_PATH);
}

/**
 * Called by the browser every few minutes while the admin is tapping, typing or scrolling on a
 * page without loading another one (a long form, say). The middleware has already moved the idle
 * clock on by the time this runs; this only checks the session is still an admin's.
 */
export async function keepAdminSessionAlive(): Promise<void> {
  await requireAdmin();
}
