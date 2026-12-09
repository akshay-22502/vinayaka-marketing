import type { Metadata } from "next";
import Link from "next/link";
import { FilterMenu } from "@/components/admin/FilterMenu";
import { ListSummary, ListToolbar } from "@/components/admin/ListToolbar";
import { PageHeader } from "@/components/admin/PageHeader";
import { PurchaseTable } from "@/components/admin/PurchaseTable";
import { PURCHASE_LIST_COLUMNS, withSums, type PurchaseListRow } from "@/lib/admin/purchase-list";
import {
  PURCHASE_DESTINATIONS,
  PURCHASE_STATUSES,
  PURCHASE_STATUS_LABELS,
  parsePurchaseFilters,
  purchasesHref,
} from "@/lib/admin/purchases";
import { clampPage, pageCount, rangeForPage } from "@/lib/admin/quote-filters";
import { requireAdmin } from "@/lib/admin/require-admin";
import { countryName } from "@/lib/format";

export const metadata: Metadata = { title: "Purchases" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PurchasesPage({ searchParams }: Props) {
  const { supabase } = await requireAdmin("purchases", "view");
  const filters = parsePurchaseFilters(await searchParams);

  // Counted first, so a page past the end can be pulled back to the last page.
  let countQuery = supabase.from("purchases").select("id", { count: "exact", head: true });
  if (filters.destination) countQuery = countQuery.eq("destination", filters.destination);
  if (filters.status) countQuery = countQuery.eq("status", filters.status);
  if (filters.supplier) countQuery = countQuery.eq("supplier_id", filters.supplier);
  const counted = await countQuery;
  if (counted.error) throw new Error(`Could not count purchases: ${counted.error.message}`);

  const total = counted.count ?? 0;
  const page = clampPage(filters.page, total);
  const pages = pageCount(total);
  const { from, to } = rangeForPage(page);

  // Newest order first; the id breaks ties so a purchase never moves between pages.
  let listQuery = supabase
    .from("purchases")
    .select(PURCHASE_LIST_COLUMNS)
    .order("order_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to);
  if (filters.destination) listQuery = listQuery.eq("destination", filters.destination);
  if (filters.status) listQuery = listQuery.eq("status", filters.status);
  if (filters.supplier) listQuery = listQuery.eq("supplier_id", filters.supplier);
  const listed = await listQuery;
  if (listed.error) throw new Error(`Could not load purchases: ${listed.error.message}`);
  const rows = await withSums(supabase, (listed.data ?? []) as unknown as PurchaseListRow[]);

  let supplierName: string | null = null;
  if (filters.supplier) {
    const supplier = await supabase.from("suppliers").select("name").eq("id", filters.supplier).maybeSingle();
    supplierName = (supplier.data as { name?: string } | null)?.name ?? "Unknown supplier";
  }

  const anyFilter = filters.destination !== null || filters.status !== null || filters.supplier !== null;

  return (
    <>
      <PageHeader
        title="Purchases"
        intro="What you bought from suppliers, with shipping and import costs and the landed cost. Only you can see this."
        action={
          <Link href={filters.supplier ? `/admin/purchases/new?supplier=${filters.supplier}` : "/admin/purchases/new"} className="btn btn-primary">
            New purchase
          </Link>
        }
      />

      <ListToolbar
        clearHref={anyFilter ? "/admin/purchases" : null}
        filters={
          <>
            {supplierName ? (
              <Link href={purchasesHref({ ...filters, supplier: null, page: 1 })} className="filter-chip filter-chip-on">
                <span className="text-white/75">Supplier:</span>
                <span className="max-w-[14rem] truncate">{supplierName}</span>
                <span className="sr-only">(Show all suppliers)</span>
                <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l8 8M14 6l-8 8" />
                </svg>
              </Link>
            ) : null}
            <FilterMenu
              label="Into"
              groupLabel="Filter by destination"
              value={filters.destination ? countryName(filters.destination) : "All"}
              narrowed={filters.destination !== null}
              options={[
                { href: purchasesHref({ ...filters, destination: null, page: 1 }), label: "All countries", active: filters.destination === null },
                ...PURCHASE_DESTINATIONS.map((destination) => ({
                  href: purchasesHref({ ...filters, destination, page: 1 }),
                  label: countryName(destination),
                  active: filters.destination === destination,
                })),
              ]}
            />
            <FilterMenu
              label="Status"
              groupLabel="Filter by status"
              value={filters.status ? PURCHASE_STATUS_LABELS[filters.status] : "All"}
              narrowed={filters.status !== null}
              options={[
                { href: purchasesHref({ ...filters, status: null, page: 1 }), label: "All statuses", active: filters.status === null },
                ...PURCHASE_STATUSES.map((status) => ({
                  href: purchasesHref({ ...filters, status, page: 1 }),
                  label: PURCHASE_STATUS_LABELS[status],
                  active: filters.status === status,
                })),
              ]}
            />
          </>
        }
      />

      {rows.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          {anyFilter ? "No purchases match these filters." : "There are no purchases yet. Add a supplier first, then the first purchase."}
        </p>
      ) : (
        <>
          <ListSummary>
            Showing {from + 1}–{from + rows.length} of {total} {total === 1 ? "purchase" : "purchases"}
          </ListSummary>
          <PurchaseTable rows={rows} caption="Purchases, newest order first" />
        </>
      )}

      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={purchasesHref({ ...filters, page: page - 1 })} rel="prev" className="btn btn-secondary">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm font-semibold text-slate-700">
            Page {page} of {pages}
          </p>
          {page < pages ? (
            <Link href={purchasesHref({ ...filters, page: page + 1 })} rel="next" className="btn btn-secondary">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
