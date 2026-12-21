"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { PortalFormState } from "@/app/portal/actions";
import { cleanCode } from "@/lib/admin/login-code";
import { hitRateLimits, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { cleanPortalEmail } from "@/lib/portal/roles";
import { recordSupplierEvent } from "@/lib/supplier-portal/events";
import { checkSupplierCode, hasSupplierAccess, sendSupplierCode } from "@/lib/supplier-portal/login-code";
import { SUPPLIER_COMPANY_COOKIE, SUPPLIER_LOGIN_PATH, requireSupplierPortal } from "@/lib/supplier-portal/session";
import { clientIp, hashIp } from "@/lib/quote/ip";
import { supabaseCookieOptions } from "@/lib/supabase/config";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/service";

// Supplier portal sign-in with an emailed code, sign-out and the supplier switcher. Works like the
// buyer portal's (src/app/portal/actions.ts), with its own cookie, limits and code hashes.

const EMAIL_COOKIE = "tt-supplier-email";
const VERIFY_PATH = "/supplier/login/verify";

const LIMITS = {
  sendPerIp: { max: 10, windowSeconds: 15 * 60 },
  sendPerEmail: { max: 5, windowSeconds: 15 * 60 },
  sendPerEmailDaily: { max: 20, windowSeconds: 24 * 60 * 60 },
  checkPerEmail: { max: 10, windowSeconds: 15 * 60 },
} as const;

async function rememberEmail(email: string): Promise<void> {
  (await cookies()).set(EMAIL_COOKIE, email, {
    httpOnly: true,
    secure: supabaseCookieOptions().secure,
    sameSite: "lax",
    path: "/supplier",
    maxAge: 30 * 60,
  });
}

async function rememberedEmail(): Promise<string | null> {
  return cleanPortalEmail((await cookies()).get(EMAIL_COOKIE)?.value);
}

/** Step 1: emails a code when the address has supplier access. The answer is the same either way. */
export async function requestSupplierCode(_previous: PortalFormState, form: FormData): Promise<PortalFormState> {
  const email = cleanPortalEmail(form.get("email"));
  if (!email) return { error: "Type the email address your login was sent to." };

  const network = hashIp(clientIp(await headers()), process.env.IP_HASH_SALT ?? "supplier");
  const allowed = await hitRateLimits([
    [`supplier-send-ip:${network}`, LIMITS.sendPerIp],
    [`supplier-send:${email}`, LIMITS.sendPerEmail],
    [`supplier-send-day:${email}`, LIMITS.sendPerEmailDaily],
  ]);
  if (!allowed) return { error: RATE_LIMITED_MESSAGE };

  let access: boolean;
  try {
    access = await hasSupplierAccess(email);
  } catch (error) {
    console.error(error);
    return { error: "We could not check that just now. Please try again." };
  }
  if (access) {
    const sent = await sendSupplierCode(email);
    if (!sent.ok) return { error: sent.error };
  }
  await rememberEmail(email);
  redirect(`${VERIFY_PATH}?sent=1`);
}

/** Emails a new code to the remembered address (the older one stops working). */
export async function resendSupplierCode(): Promise<PortalFormState> {
  const email = await rememberedEmail();
  if (!email) redirect(SUPPLIER_LOGIN_PATH);
  const allowed = await hitRateLimits([
    [`supplier-send:${email}`, LIMITS.sendPerEmail],
    [`supplier-send-day:${email}`, LIMITS.sendPerEmailDaily],
  ]);
  if (!allowed) return { error: RATE_LIMITED_MESSAGE };
  if (await hasSupplierAccess(email).catch(() => false)) {
    const sent = await sendSupplierCode(email);
    if (!sent.ok) return { error: sent.error };
  }
  return { notice: "If this email has supplier portal access, a new code is on its way. Use the newest one." };
}

const CODE_MESSAGES = {
  wrong: "That code is not right. Check the latest email and try again.",
  tooMany: 'Too many wrong codes. Tap "Email me a new code" and use the new one.',
  expired: 'This code has expired or was replaced by a newer one. Tap "Email me a new code".',
  failed: "We could not sign you in just now. Please try again.",
  format: "Type the 6-digit code from the email.",
} as const;

/**
 * Step 2: checks the code; when it is right, opens a Supabase session for the person's account (made
 * on the server with a one-time token, so no link ever leaves the server) and goes to the portal.
 */
export async function verifySupplierCode(_previous: PortalFormState, form: FormData): Promise<PortalFormState> {
  const email = await rememberedEmail();
  if (!email) redirect(SUPPLIER_LOGIN_PATH);
  const code = cleanCode(form.get("code"));
  if (!code) return { error: CODE_MESSAGES.format };
  if (!(await hitRateLimits([[`supplier-check:${email}`, LIMITS.checkPerEmail]]))) return { error: RATE_LIMITED_MESSAGE };

  const outcome = await checkSupplierCode(email, code);
  if (outcome === "wrong") return { error: CODE_MESSAGES.wrong };
  if (outcome === "too_many") return { error: CODE_MESSAGES.tooMany };
  if (outcome === "expired") return { error: CODE_MESSAGES.expired };
  if (outcome !== "ok") return { error: CODE_MESSAGES.failed };

  // Access may have been removed while the code was on its way.
  if (!(await hasSupplierAccess(email).catch(() => false))) return { error: CODE_MESSAGES.expired };

  const service = getServiceClient();
  const link = await service.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) {
    console.error("Could not make the supplier session", link.error);
    return { error: CODE_MESSAGES.failed };
  }
  const supabase = await getServerClient();
  const opened = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
  if (opened.error || !opened.data.user) {
    console.error("Could not open the supplier session", opened.error);
    return { error: CODE_MESSAGES.failed };
  }

  // Note the sign-in (the first one turns "invited" into "active") in each supplier's history.
  const userId = opened.data.user.id;
  const now = new Date().toISOString();
  await service.from("supplier_portal_members").update({ user_id: userId }).eq("email", email).neq("status", "removed").neq("user_id", userId);
  await service.from("supplier_portal_members").update({ user_id: userId }).eq("email", email).neq("status", "removed").is("user_id", null);
  await service.from("supplier_portal_members").update({ last_sign_in_at: now }).eq("user_id", userId).neq("status", "removed");
  await service.from("supplier_portal_members").update({ status: "active" }).eq("user_id", userId).eq("status", "invited");
  const { data: rows } = await service.from("supplier_portal_members").select("id, supplier_id, name").eq("user_id", userId).neq("status", "removed");
  for (const row of (rows ?? []) as { id: string; supplier_id: string; name: string }[]) {
    await recordSupplierEvent(
      { kind: "supplier", userId, name: row.name || email },
      { supplierId: row.supplier_id, action: "signed_in", detail: email, memberId: row.id },
    );
  }

  (await cookies()).delete({ name: EMAIL_COOKIE, path: "/supplier" });
  redirect("/supplier");
}

/** Signs out of the supplier portal on this device. */
export async function signOutSupplier(): Promise<void> {
  const supabase = await getServerClient();
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  redirect(`${SUPPLIER_LOGIN_PATH}?signed-out=1`);
}

/** Switches to another of the person's suppliers (form field: supplier_id). */
export async function switchSupplier(form: FormData): Promise<void> {
  const { memberships } = await requireSupplierPortal();
  const wanted = String(form.get("supplier_id") ?? "");
  if (memberships.some((m) => m.supplier_id === wanted)) {
    (await cookies()).set(SUPPLIER_COMPANY_COOKIE, wanted, {
      httpOnly: true,
      secure: supabaseCookieOptions().secure,
      sameSite: "lax",
      path: "/supplier",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  redirect("/supplier");
}
