import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/service";
import type { PortalRole } from "./roles";

export const PORTAL_LOGIN_PATH = "/portal/login";
/** Where a signed-in user without portal access is sent (the login page explains why). */
export const PORTAL_NO_ACCESS_PATH = "/portal/login?error=no-access";
/** The cookie that remembers which company a member of several companies is looking at. */
export const PORTAL_COMPANY_COOKIE = "tt-portal-company";

export type PortalMembership = {
  id: string;
  buyer_id: string;
  role: PortalRole;
  company: string;
  country: string;
};

export type PortalSession = {
  userId: string;
  email: string;
  supabase: SupabaseClient;
  memberships: PortalMembership[];
  /** The company being looked at now. */
  current: PortalMembership;
};

type MemberRow = { id: string; buyer_id: string; role: PortalRole };

/**
 * The signed-in member's companies, read with their own session, so row level security decides
 * (a member only sees their own rows). The company names come through the server, because buyers
 * cannot read wholesale_buyers directly.
 */
async function loadMemberships(supabase: SupabaseClient, userId: string): Promise<PortalMembership[]> {
  const { data, error } = await supabase
    .from("portal_members")
    .select("id, buyer_id, role")
    .eq("user_id", userId)
    .neq("status", "removed");
  if (error) throw new Error(`Could not load portal access: ${error.message}`);
  const rows = (data ?? []) as MemberRow[];
  if (rows.length === 0) return [];

  // Company names: the member may see their own companies' names. Read by the server for exactly
  // the ids that row level security has just returned.
  const companies = await getServiceClient()
    .from("wholesale_buyers")
    .select("id, company, country")
    .in(
      "id",
      rows.map((row) => row.buyer_id),
    );
  if (companies.error) throw new Error(`Could not load portal companies: ${companies.error.message}`);
  const byId = new Map((companies.data ?? []).map((row) => [row.id as string, row as { company: string; country: string }]));
  return rows
    .map((row) => ({ ...row, company: byId.get(row.buyer_id)?.company ?? "Your company", country: byId.get(row.buyer_id)?.country ?? "" }))
    .sort((a, b) => a.company.localeCompare(b.company));
}

/** Picks the company in the cookie when the member belongs to it, otherwise the first one. */
export function pickCurrent(memberships: PortalMembership[], wanted: string | undefined): PortalMembership | undefined {
  return memberships.find((m) => m.buyer_id === wanted) ?? memberships[0];
}

/**
 * Gate for every portal page and action except the login pages. Like requireAdmin(), call it in
 * every page and Server Action, not only the layout.
 *
 *  - No valid session: to the portal login page.
 *  - A session without portal access (an admin, or a member whose access was removed): to the
 *    login page with a note. The session is not signed out, so an admin keeps their admin session.
 *  - A member: their id, a client with their session (row level security applies), their
 *    companies and the one being looked at.
 */
export const requirePortal = cache(async (): Promise<PortalSession> => {
  const supabase = await getServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect(PORTAL_LOGIN_PATH);

  const memberships = await loadMemberships(supabase, data.user.id);
  const current = pickCurrent(memberships, (await cookies()).get(PORTAL_COMPANY_COOKIE)?.value);
  if (!current) redirect(PORTAL_NO_ACCESS_PATH);

  return { userId: data.user.id, email: data.user.email ?? "", supabase, memberships, current };
});
