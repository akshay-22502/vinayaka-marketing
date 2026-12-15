import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BounceRecord } from "@/lib/email/bounces";

/**
 * Every buyer, supplier and person with an email address, ready to match failed addresses against.
 * Read with the admin's session, so a team member limited to some countries only matches their own.
 */
export async function loadBounceRecords(supabase: SupabaseClient): Promise<BounceRecord[]> {
  const [buyers, suppliers, people] = await Promise.all([
    supabase.from("wholesale_buyers").select("id, company, email, email_status").neq("email", ""),
    supabase.from("suppliers").select("id, name, email").neq("email", ""),
    supabase.from("people").select("buyer_id, supplier_id, title, name, email").neq("email", ""),
  ]);
  if (buyers.error) throw new Error(`Could not load buyers: ${buyers.error.message}`);
  if (suppliers.error) throw new Error(`Could not load suppliers: ${suppliers.error.message}`);
  if (people.error) throw new Error(`Could not load people: ${people.error.message}`);

  const companies = new Map<string, string>();
  const records: BounceRecord[] = [];
  for (const row of buyers.data ?? []) {
    companies.set(row.id as string, row.company as string);
    records.push({
      kind: "buyer",
      id: row.id as string,
      company: row.company as string,
      via: "company",
      email: row.email as string,
      alreadyBounced: row.email_status === "bounced",
    });
  }
  for (const row of suppliers.data ?? []) {
    companies.set(row.id as string, row.name as string);
    records.push({ kind: "supplier", id: row.id as string, company: row.name as string, via: "company", email: row.email as string });
  }
  const bouncedBuyers = new Set((buyers.data ?? []).filter((row) => row.email_status === "bounced").map((row) => row.id as string));
  for (const row of people.data ?? []) {
    const kind = row.buyer_id ? "buyer" : "supplier";
    const id = (row.buyer_id ?? row.supplier_id) as string | null;
    const company = id ? companies.get(id) : undefined;
    // A person of a company the admin cannot see is left out (row level security hid the company).
    if (!id || !company) continue;
    records.push({
      kind,
      id,
      company,
      via: "person",
      person: [row.title, row.name].filter(Boolean).join(" "),
      email: row.email as string,
      ...(kind === "buyer" ? { alreadyBounced: bouncedBuyers.has(id) } : {}),
    });
  }
  return records;
}
