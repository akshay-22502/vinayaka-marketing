"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACTIVITY_COOKIE, activityCookieOptions } from "@/lib/admin/idle";
import { CHECK_FAILED_MESSAGE } from "@/lib/admin/login-state";
import { isAdmin, LOGIN_PATH, NOT_ADMIN_PATH, requireAdmin } from "@/lib/admin/require-admin";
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

  const supabase = await getServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) {
    // Only outcomes that say nothing about the account get their own text.
    if (error?.status === 429) return { error: TOO_MANY_ATTEMPTS };
    if (error?.name === "AuthRetryableFetchError") return { error: UNAVAILABLE };
    return { error: WRONG_CREDENTIALS };
  }

  let admin: boolean;
  try {
    admin = await isAdmin(supabase);
  } catch (checkError) {
    // The password was right but we cannot tell whether this is an admin. Do not leave a session
    // behind; let the person try again from the form, not from an error page.
    console.error("Could not check admin access after sign-in", checkError);
    await supabase.auth.signOut().catch(() => undefined);
    return { error: CHECK_FAILED_MESSAGE };
  }

  if (!admin) {
    await supabase.auth.signOut();
    redirect(NOT_ADMIN_PATH);
  }
  // Start the idle clock now. An old time left over from an earlier session would otherwise
  // sign this new one straight out again.
  (await cookies()).set(ACTIVITY_COOKIE, String(Date.now()), activityCookieOptions(supabaseCookieOptions().secure));
  redirect("/admin");
}

/** Ends the session (on the server too) and returns to the login page. */
export async function signOut(): Promise<void> {
  const supabase = await getServerClient();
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
