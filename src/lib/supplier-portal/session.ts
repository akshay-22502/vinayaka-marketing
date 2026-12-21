import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/service";

export const SUPPLIER_LOGIN_PATH = "/supplier/login";
export const SUPPLIER_NO_ACCESS_PATH = "/supplier/login?error=no-access";
/** Remembers which supplier a person with logins at several suppliers is looking at. */
export const SUPPLIER_COMPANY_COOKIE = "tt-supplier-company";

export type SupplierMembership = {
  /** supplier_portal_members.id */
  id: string;
  supplier_id: string;
  name: string;
  supplier: string;
};

export type SupplierSession = {
  userId: string;
  email: string;
  supabase: SupabaseClient;
  memberships: SupplierMembership[];
  current: SupplierMembership;
};

/**
 * The signed-in person's suppliers, read with their own session, so row level security decides.
 * Supplier names come through the server, for exactly the ids row level security returned.
 */
async function loadMemberships(supabase: SupabaseClient, userId: string): Promise<SupplierMembership[]> {
  const { data, error } = await supabase
    .from("supplier_portal_members")
    .select("id, supplier_id, name")
    .eq("user_id", userId)
    .neq("status", "removed");
  if (error) throw new Error(`Could not load supplier access: ${error.message}`);
  const rows = (data ?? []) as { id: string; supplier_id: string; name: string }[];
  if (rows.length === 0) return [];
  const suppliers = await getServiceClient()
    .from("suppliers")
    .select("id, name")
    .in(
      "id",
      rows.map((row) => row.supplier_id),
    );
  if (suppliers.error) throw new Error(`Could not load suppliers: ${suppliers.error.message}`);
  const names = new Map((suppliers.data ?? []).map((row) => [row.id as string, row.name as string]));
  return rows
    .map((row) => ({ ...row, supplier: names.get(row.supplier_id) ?? "Your company" }))
    .sort((a, b) => a.supplier.localeCompare(b.supplier));
}

export function pickSupplier(memberships: SupplierMembership[], wanted: string | undefined): SupplierMembership | undefined {
  return memberships.find((m) => m.supplier_id === wanted) ?? memberships[0];
}

/**
 * Gate for every supplier portal page and action except the login pages. Call it in every page and
 * Server Action, not only the layout.
 *  - No session: to the login page.
 *  - A session without supplier access (an admin, a buyer, or a removed login): to the login page
 *    with a note (the session itself is kept).
 */
export const requireSupplierPortal = cache(async (): Promise<SupplierSession> => {
  const supabase = await getServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect(SUPPLIER_LOGIN_PATH);
  const memberships = await loadMemberships(supabase, data.user.id);
  const current = pickSupplier(memberships, (await cookies()).get(SUPPLIER_COMPANY_COOKIE)?.value);
  if (!current) redirect(SUPPLIER_NO_ACCESS_PATH);
  return { userId: data.user.id, email: data.user.email ?? "", supabase, memberships, current };
});
