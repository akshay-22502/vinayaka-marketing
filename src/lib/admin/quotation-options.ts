import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import type { QuotationOption } from "@/lib/email/attachments";

const RECENT_LIMIT = 50;

type Row = { id: string; quote_number: string; company: string; buyer_id: string | null };

/** "TTB-QT-261208-01 · Company" as the attachment picker shows a quotation. */
export function quotationOptionLabel(row: Pick<Row, "quote_number" | "company">): string {
  return `${row.quote_number} · ${row.company}`;
}

/**
 * Quotations to offer as email attachments, newest first. With `buyerIds`, those buyers'
 * quotations come first; with `onlyBuyers`, nothing else is offered.
 */
export async function loadQuotationOptions(
  supabase: SupabaseClient,
  { buyerIds = [], onlyBuyers = false }: { buyerIds?: readonly string[]; onlyBuyers?: boolean } = {},
): Promise<QuotationOption[]> {
  let query = supabase.from("sales_quotations").select("id, quote_number, company, buyer_id").order("created_at", { ascending: false }).order("id");
  if (onlyBuyers) {
    if (!buyerIds.length) return [];
    query = query.in("buyer_id", [...buyerIds]);
  }
  const { data, error } = await query.limit(RECENT_LIMIT);
  if (error) {
    console.error("Could not load quotations for attachments", error);
    return [];
  }
  const rows = (data ?? []) as Row[];
  const theirs = rows.filter((row) => row.buyer_id && buyerIds.includes(row.buyer_id));
  const rest = rows.filter((row) => !theirs.includes(row));
  return [...theirs, ...rest].map((row) => ({ id: row.id, label: quotationOptionLabel(row) }));
}

/** The quotation named by a page's `?attach=<id>`, as an attachment option, or null. */
export async function loadAttachQuotation(supabase: SupabaseClient, id: string | undefined): Promise<QuotationOption | null> {
  if (!id || !UUID_PATTERN.test(id)) return null;
  const { data, error } = await supabase.from("sales_quotations").select("id, quote_number, company").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return { id: data.id as string, label: quotationOptionLabel(data as Pick<Row, "quote_number" | "company">) };
}
