"use server";

import { canView } from "@/lib/admin/access";
import { buyerPlace, containsPattern } from "@/lib/admin/buyers";
import { requireAdmin } from "@/lib/admin/require-admin";
import { countryName } from "@/lib/format";

export type FoundRecord = { kind: "Buyer" | "Supplier" | "Quotation"; label: string; detail: string; href: string };

const PER_KIND = 5;

/**
 * Buyers, suppliers and quotations whose name (or quotation number) contains the text, for Find in
 * the menu. Only from the sections this admin may open, and row level security narrows the rows to
 * their countries.
 */
export async function findRecords(text: string): Promise<FoundRecord[]> {
  const { supabase, access } = await requireAdmin();
  const query = (typeof text === "string" ? text : "").trim().slice(0, 100);
  if (query.length < 2) return [];
  const pattern = containsPattern(query);

  const [buyers, suppliers, quotations, numbers] = await Promise.all([
    canView(access, "buyers")
      ? supabase.from("wholesale_buyers").select("id, company, country, city, state").ilike("company", pattern).order("company").limit(PER_KIND)
      : null,
    canView(access, "suppliers") ? supabase.from("suppliers").select("id, name, country, city").ilike("name", pattern).order("name").limit(PER_KIND) : null,
    canView(access, "quotations")
      ? supabase.from("sales_quotations").select("id, quote_number, company").ilike("company", pattern).order("created_at", { ascending: false }).limit(PER_KIND)
      : null,
    canView(access, "quotations")
      ? supabase.from("sales_quotations").select("id, quote_number, company").ilike("quote_number", pattern).order("created_at", { ascending: false }).limit(PER_KIND)
      : null,
  ]);
  for (const result of [buyers, suppliers, quotations, numbers]) {
    if (result?.error) throw new Error(`Could not search: ${result.error.message}`);
  }

  const quotationRows = new Map([...(numbers?.data ?? []), ...(quotations?.data ?? [])].map((row) => [row.id as string, row]));
  return [
    ...(buyers?.data ?? []).map((row) => ({
      kind: "Buyer" as const,
      label: row.company as string,
      detail: buyerPlace({ location: "", city: row.city ?? "", state: row.state ?? "" }, countryName(row.country)),
      href: `/admin/buyers/${row.id}`,
    })),
    ...(suppliers?.data ?? []).map((row) => ({
      kind: "Supplier" as const,
      label: row.name as string,
      detail: buyerPlace({ location: "", city: row.city ?? "", state: "" }, row.country ?? ""),
      href: `/admin/suppliers/${row.id}`,
    })),
    ...[...quotationRows.values()].slice(0, PER_KIND).map((row) => ({
      kind: "Quotation" as const,
      label: row.company as string,
      detail: row.quote_number as string,
      href: `/admin/quotations/${row.id}`,
    })),
  ];
}
