"use server";

import { createClient } from "@supabase/supabase-js";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { ownPasswordSchema, WRONG_CURRENT_MESSAGE } from "@/lib/admin/own-password";
import { hitRateLimit, LIMITS, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { requireAdmin } from "@/lib/admin/require-admin";
import { parseForm } from "@/lib/admin/schemas";
import { supabasePublicConfig } from "@/lib/supabase/config";

const FAILED_MESSAGE = "Could not change the password. Please try again.";

/**
 * Whether `password` is the account's current password. Checked with a throwaway client (no
 * cookies), so the admin's own session is not touched; the session that check makes is signed
 * out again straight away (scope "local" ends only that one session).
 */
async function currentPasswordIsRight(email: string, password: string): Promise<boolean | "error"> {
  const { url, anonKey } = supabasePublicConfig();
  const check = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await check.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    if (error && (error.status === 429 || error.name === "AuthRetryableFetchError")) return "error";
    return false;
  }
  await check.auth.signOut({ scope: "local" }).catch(() => undefined);
  return true;
}

/**
 * Admin > Change password: the signed-in admin (any admin, super or team member) sets a new
 * password for their own account after typing the current one. This browser stays signed in;
 * Supabase signs the account out everywhere else.
 */
export async function changeOwnPassword(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { userId, supabase } = await requireAdmin();
  const parsed = parseForm(ownPasswordSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  if (!(await hitRateLimit(`own-password:${userId}`, LIMITS.loginPerEmail))) {
    return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });
  }

  const { data: user, error: userError } = await supabase.auth.getUser();
  const email = user.user?.email;
  if (userError || !email || user.user?.id !== userId) return failure({ [FORM_ERROR]: FAILED_MESSAGE });

  const right = await currentPasswordIsRight(email, parsed.data.current_password);
  if (right === "error") return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });
  if (!right) return failure({ current_password: WRONG_CURRENT_MESSAGE });

  // With the admin's own session: Supabase keeps this session and signs out their other devices.
  const updated = await supabase.auth.updateUser({ password: parsed.data.new_password });
  if (updated.error) {
    if (updated.error.code === "reauthentication_needed") {
      return failure({ [FORM_ERROR]: "For safety, sign out and sign in again, then change the password straight away." });
    }
    console.error("Could not change the password", updated.error);
    return failure({ new_password: "Could not use this password. Try another one." });
  }
  return { ok: true };
}
