import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildContactIndex, type ContactIndex, type ContactRecord } from "@/lib/email/inbox";

/**
 * Every buyer and supplier that has an email address, indexed for matching the senders and
 * recipients of inbox messages. Read with the admin's session (row level security applies).
 */
export async function loadContactIndex(supabase: SupabaseClient): Promise<ContactIndex> {
  const [buyers, suppliers] = await Promise.all([
    supabase.from("wholesale_buyers").select("id, company, email, status").neq("email", ""),
    supabase.from("suppliers").select("id, name, email").neq("email", ""),
  ]);
  if (buyers.error) throw new Error(`Could not load buyers: ${buyers.error.message}`);
  if (suppliers.error) throw new Error(`Could not load suppliers: ${suppliers.error.message}`);
  const records: ContactRecord[] = [
    ...(buyers.data ?? []).map((row) => ({ kind: "buyer" as const, id: row.id as string, name: row.company as string, email: row.email as string, status: row.status as string })),
    ...(suppliers.data ?? []).map((row) => ({ kind: "supplier" as const, id: row.id as string, name: row.name as string, email: row.email as string })),
  ];
  return buildContactIndex(records);
}
