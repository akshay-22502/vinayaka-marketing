import { parseBuyerFilters } from "@/lib/admin/buyers";
import { exportFileName, parseExportFormat } from "@/lib/admin/list-export";
import { loadBuyerExport } from "@/lib/admin/list-export-load";
import { listExportResponse } from "@/lib/admin/list-export-response";
import { canView } from "@/lib/admin/access";
import { requireAdmin } from "@/lib/admin/require-admin";
import { exportGate } from "@/lib/admin/data-code";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Admin > Buyers as Excel or PDF (admins only, after an emailed export code): ?format=xlsx|pdf plus the list's own filters. Every matching buyer, not one page. */
export async function GET(request: Request) {
  const { userId, supabase, access } = await requireAdmin("buyers", "view");
  if (!canView(access, "exports")) return new Response("You do not have access to downloads.", { status: 403 });
  // A fresh emailed code first (unless one was typed in this session in the last few minutes).
  // Super admins (Akshay) skip it: their sign-in code is enough.
  const gate = access.isSuper ? null : await exportGate(request, userId, supabase);
  if (gate) return gate;
  const url = new URL(request.url);
  const format = parseExportFormat(url.searchParams.get("format"));
  if (!format) return new Response("Unknown format", { status: 400 });
  const filters = parseBuyerFilters(Object.fromEntries(url.searchParams));
  const table = await loadBuyerExport(supabase, filters);
  return listExportResponse(table, format, exportFileName("buyers", format));
}
