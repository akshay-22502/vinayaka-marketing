import { parseSupplierFilters } from "@/lib/admin/suppliers";
import { exportFileName, parseExportFormat } from "@/lib/admin/list-export";
import { loadSupplierExport } from "@/lib/admin/list-export-load";
import { listExportResponse } from "@/lib/admin/list-export-response";
import { requireAdmin } from "@/lib/admin/require-admin";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Admin > Suppliers as Excel or PDF (admins only): ?format=xlsx|pdf plus the list's own filters. Every matching supplier, not one page. */
export async function GET(request: Request) {
  const { supabase } = await requireAdmin();
  const url = new URL(request.url);
  const format = parseExportFormat(url.searchParams.get("format"));
  if (!format) return new Response("Unknown format", { status: 400 });
  const filters = parseSupplierFilters(Object.fromEntries(url.searchParams));
  const table = await loadSupplierExport(supabase, filters);
  return listExportResponse(table, format, exportFileName("suppliers", format));
}
