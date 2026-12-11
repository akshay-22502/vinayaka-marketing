import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { IDLE_LOGIN_PATH, IDLE_SIGNED_OUT_HEADER } from "@/lib/admin/idle";
import { cache } from "react";
import { getServerClient } from "@/lib/supabase/server";
import { allows, parseAccess, type AdminAccess, type AdminSection, type NeededLevel } from "./access";

/** Where a visitor without an admin session is sent. */
export const LOGIN_PATH = "/admin/login";
/** Where a signed-in user who is not an admin is sent (the login page explains why). */
export const NOT_ADMIN_PATH = "/admin/login?error=not-admin";
/** Where an admin account whose session has not typed its emailed sign-in code yet is sent. */
export const VERIFY_PATH = "/admin/login/verify";

/**
 * Whether the user behind this client is an admin, according to the database
 * (`is_admin()` reads the `admins` table with the caller's JWT). Throws when the
 * check cannot be made, so an outage is an error page and not a false "no".
 */
export async function isAdmin(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) throw new Error(`Could not check admin access: ${error.message}`);
  return data === true;
}

/**
 * Whether the user's account is in the admins table, whether or not this session has typed its
 * sign-in code (`is_admin()` needs both). Tells "needs the code" apart from "not an admin".
 * Throws when the check cannot be made.
 */
export async function isAdminAccount(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin_account");
  if (error) throw new Error(`Could not check admin access: ${error.message}`);
  return data === true;
}

/** Where an admin is sent when they open a section they do not have (the dashboard explains). */
export const NO_SECTION_PATH = "/admin?denied=1";

/** What the signed-in admin may do, from admin_my_access(). Throws when it cannot be read. */
export async function loadAccess(supabase: SupabaseClient, userId: string): Promise<AdminAccess> {
  const { data, error } = await supabase.rpc("admin_my_access");
  if (error) throw new Error(`Could not read admin access: ${error.message}`);
  return parseAccess(userId, data);
}

/**
 * Gate for everything under /admin except the login page. Call it first in every
 * protected page, layout and Server Action. A layout alone is not enough: Next does
 * not render a layout again when you move between its pages, and Server Actions are
 * public endpoints that never go through a layout.
 *
 *  - No valid session: redirects to the login page (with a note when the middleware has just
 *    signed the admin out after an hour without activity).
 *  - An admin account whose session has not typed its emailed sign-in code yet: redirects to
 *    the code page (the session stays, so the code can be typed in).
 *  - A session that is not an admin (or a turned-off team member): signs it out, then redirects
 *    to the login page with `?error=not-admin`.
 *  - With a section: an admin without that level on it is sent to the dashboard, which says why.
 *    The database refuses the same things (row level security checks the same levels).
 *  - An admin: returns their id, what they may do, and a Supabase client that carries their
 *    session, so row level security applies to everything they do.
 *
 * Who the user is comes from `auth.getUser()`, which Supabase Auth verifies;
 * `getSession()` only decodes the cookie and must not be used for this. Wrapped in
 * React's `cache`, so a layout and a page rendered for the same request check once.
 */
export const requireAdmin = cache(
  async (
    section?: AdminSection,
    needed: NeededLevel = "view",
  ): Promise<{ userId: string; supabase: SupabaseClient; access: AdminAccess }> => {
    const admin = await signedInAdmin();
    if (section && !allows(admin.access, section, needed)) redirect(NO_SECTION_PATH);
    return admin;
  },
);

/** Gate for the team pages (users, roles, sign-in log): super admins only. */
export async function requireSuperAdmin(): Promise<{ userId: string; supabase: SupabaseClient; access: AdminAccess }> {
  const admin = await signedInAdmin();
  if (!admin.access.isSuper) redirect(NO_SECTION_PATH);
  return admin;
}

const signedInAdmin = cache(async (): Promise<{ userId: string; supabase: SupabaseClient; access: AdminAccess }> => {
  const supabase = await getServerClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    const idle = (await headers()).get(IDLE_SIGNED_OUT_HEADER) === "1";
    redirect(idle ? IDLE_LOGIN_PATH : LOGIN_PATH);
  }

  if (!(await isAdmin(supabase))) {
    if (await isAdminAccount(supabase)) redirect(VERIFY_PATH);
    // In a Server Component the cookies cannot be cleared, but this ends the session on
    // the server, so the leftover cookie is useless. Actions clear the cookies as well.
    await supabase.auth.signOut();
    redirect(NOT_ADMIN_PATH);
  }

  const access = await loadAccess(supabase, data.user.id);
  return { userId: data.user.id, supabase, access };
});
