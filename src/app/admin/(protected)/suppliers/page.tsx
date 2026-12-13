import { ListSummary, ListToolbar } from "@/components/admin/ListToolbar";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { SearchIcon } from "@/components/admin/BuyerListControls";
import { FilterMenu } from "@/components/admin/FilterMenu";
import { ExportLinks } from "@/components/admin/ExportLinks";
import { canView } from "@/lib/admin/access";
import { PageHeader } from "@/components/admin/PageHeader";
import { ScamBadge } from "@/components/admin/ScamFlag";
import {
  BUYER_PRIORITIES,
  BUYER_PRIORITY_LABELS,
  SCAM_FILTERS,
  SCAM_FILTER_LABELS,
  SCAM_FILTER_SUMMARY,
  buyerPlace,
  distinctCities,
  type BuyerPriority,
  type PriorityFilter,
  type ScamFilter,
} from "@/lib/admin/buyers";
import { clampPage, pageCount, rangeForPage } from "@/lib/admin/quote-filters";
import { CONTACT_FILTERS, CONTACT_FILTER_HINT, CONTACT_FILTER_LABELS, contactFiltersParam, contactSummary, toggleContactFilter } from "@/lib/admin/contact-filters";
import { requireListsUnlocked } from "@/lib/admin/data-code";
import { pageHref } from "@/lib/admin/data-code-paths";
import { requireAdmin } from "@/lib/admin/require-admin";
import { SUPPLIER_SORTS, applySupplierFilters, parseSupplierFilters, suppliersHref, type SupplierFilters, type SupplierSort } from "@/lib/admin/suppliers";
import { SUPPLIER_SORT_COLUMNS, SUPPLIER_SORT_LABELS, sortSuppliers, supplierHeadingSort, supplierSortLabel, type SupplierSortRow } from "@/lib/admin/supplier-sort";

export const metadata: Metadata = { title: "Suppliers" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type SupplierListRow = { id: string; name: string; country: string; city: string; location: string; makes: string; is_scam: boolean; priority: BuyerPriority | null };

const LIST_COLUMNS = "id, name, country, city, location, makes, is_scam, priority";
/** Supabase returns at most 1000 rows a request, so the sort reads longer lists in pages. */
const SORT_PAGE = 1000;
const SORT_MAX_ROWS = 20_000;

// Same look as the admin form fields (Field.tsx is a client module, so its class is not imported here).
const searchInput =
  "block min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 text-base text-slate-900 placeholder:text-slate-500 focus:border-navy";
const cell = "px-3 py-3 align-top text-sm text-slate-700";
const headCell = "px-3 py-2.5 text-[13px] font-semibold text-slate-600";

const PRIORITY_FILTER_LABELS: Record<PriorityFilter, string> = { "": "All priorities", ...BUYER_PRIORITY_LABELS, none: "No priority set" };

const PRIORITY_BADGE: Record<BuyerPriority, string> = {
  high: "bg-orange-100 text-orange-900 ring-orange-300",
  medium: "bg-slate-100 text-slate-800 ring-slate-300",
  low: "bg-white text-slate-600 ring-slate-200",
};

/** The Sort menu: every sort, each way round. A new sort starts again at page 1. */
function sortOptions(filters: SupplierFilters) {
  return SUPPLIER_SORTS.flatMap((sort) =>
    (["asc", "desc"] as const).map((dir) => ({
      href: suppliersHref({ ...filters, sort, dir, page: 1 }),
      label: supplierSortLabel(sort, dir),
      active: filters.sort === sort && filters.dir === dir,
    })),
  );
}

/** A column heading whose name is a link that sorts the list by it (tap again for the other way round). */
function SortHeading({ filters, column, className, children }: { filters: SupplierFilters; column: SupplierSort; className: string; children?: ReactNode }) {
  const active = filters.sort === column;
  const next = supplierHeadingSort(filters, column);
  const name = SUPPLIER_SORT_LABELS[column].column;
  return (
    <th scope="col" className={className} aria-sort={active ? (filters.dir === "asc" ? "ascending" : "descending") : undefined}>
      <div className={`flex items-center gap-1 ${className.includes("text-right") ? "justify-end" : ""}`}>
        <Link
          href={suppliersHref({ ...filters, ...next, page: 1 })}
          scroll={false}
          aria-current={active ? "true" : undefined}
          aria-label={`${name}: sort by ${supplierSortLabel(next.sort, next.dir)}`}
          className="heading-sort"
        >
          {name}
          <SortArrow state={active ? filters.dir : null} />
        </Link>
        {children}
      </div>
    </th>
  );
}

function SortArrow({ state }: { state: "asc" | "desc" | null }) {
  if (state === null) {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 text-slate-400" fill="currentColor">
        <path d="M10 3.5a.75.75 0 0 1 .55.24l3 3.25a.75.75 0 1 1-1.1 1.02L10 5.35 7.55 8a.75.75 0 1 1-1.1-1.02l3-3.25A.75.75 0 0 1 10 3.5Zm-3.53 8.47a.75.75 0 0 1 1.06.04L10 14.65 12.45 12a.75.75 0 1 1 1.1 1.02l-3 3.25a.75.75 0 0 1-1.1 0l-3-3.25a.75.75 0 0 1 .02-1.05Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 ${state === "desc" ? "rotate-180" : ""}`} fill="currentColor">
      <path d="M10 4a.75.75 0 0 1 .53.22l4.25 4.25a.75.75 0 0 1-1.06 1.06l-2.97-2.97V15.25a.75.75 0 0 1-1.5 0V6.56L6.28 9.53a.75.75 0 0 1-1.06-1.06l4.25-4.25A.75.75 0 0 1 10 4Z" />
    </svg>
  );
}
export default async function SuppliersPage({ searchParams }: Props) {
  const { userId, supabase, access } = await requireAdmin("suppliers", "view");
  const params = await searchParams;
  // The list itself needs a fresh emailed code first (kept open while the lists are in use).
  // Super admins (Akshay) skip it: their sign-in code is enough.
  if (!access.isSuper) await requireListsUnlocked(userId, supabase, pageHref("/admin/suppliers", params));
  const filters = parseSupplierFilters(params);

  // The Country and City filters offer the values written on suppliers; cities are narrowed to the
  // chosen country. A failed lookup only leaves the filters with "All".
  const places = await supabase.from("suppliers").select("country, city");
  if (places.error) console.error("Could not load the supplier countries and cities", places.error);
  const placeRows = (places.data ?? []) as { country: string; city: string }[];
  const countries = distinctCities(placeRows.map((row) => ({ city: row.country })));
  const cities = distinctCities(placeRows.filter((row) => !filters.country || row.country === filters.country));

  // Every matching supplier's sort columns are read and sorted here (see supplier-sort.ts), then
  // one page of them is loaded in that order.
  const sortRows: SupplierSortRow[] = [];
  for (let at = 0; at < SORT_MAX_ROWS; at += SORT_PAGE) {
    const result = await applySupplierFilters(supabase.from("suppliers").select(SUPPLIER_SORT_COLUMNS).order("id").range(at, at + SORT_PAGE - 1), filters);
    if (result.error) throw new Error(`Could not load suppliers: ${result.error.message}`);
    const batch = (result.data ?? []) as unknown as SupplierSortRow[];
    sortRows.push(...batch);
    if (batch.length < SORT_PAGE) break;
  }
  const ordered = sortSuppliers(sortRows, filters.sort, filters.dir).map((row) => row.id);

  const total = ordered.length;
  const page = clampPage(filters.page, total);
  const pages = pageCount(total);
  const { from, to } = rangeForPage(page);

  const pageIds = ordered.slice(from, to + 1);
  let rows: SupplierListRow[] = [];
  if (pageIds.length > 0) {
    const listed = await supabase.from("suppliers").select(LIST_COLUMNS).in("id", pageIds);
    if (listed.error) throw new Error(`Could not load suppliers: ${listed.error.message}`);
    const byId = new Map(((listed.data ?? []) as unknown as SupplierListRow[]).map((row) => [row.id, row]));
    rows = pageIds.flatMap((id) => byId.get(id) ?? []);
  }

  // How many purchases each listed supplier has. A failed lookup only leaves the column empty.
  const purchaseCount = new Map<string, number>();
  if (rows.length > 0) {
    const purchases = await supabase
      .from("purchases")
      .select("supplier_id")
      .in(
        "supplier_id",
        rows.map((row) => row.id),
      );
    if (purchases.error) console.error("Could not count purchases per supplier", purchases.error);
    for (const purchase of purchases.data ?? []) {
      const id = purchase.supplier_id as string;
      purchaseCount.set(id, (purchaseCount.get(id) ?? 0) + 1);
    }
  }

  const anyFilter = filters.q !== "" || filters.country !== "" || filters.city !== "" || filters.has.length > 0 || filters.scam !== "" || filters.priority !== "";
  const sorted = { sort: filters.sort, dir: filters.dir };
  const priorityOptions = (["", ...BUYER_PRIORITIES, "none"] as PriorityFilter[]).map((priority) => ({
    href: suppliersHref({ ...filters, priority, page: 1 }),
    label: PRIORITY_FILTER_LABELS[priority],
    active: filters.priority === priority,
  }));

  return (
    <>
      <PageHeader
        title="Suppliers"
        intro="The manufacturers you buy from. Only you can see this list."
        action={
          <Link href="/admin/suppliers/new" className="btn btn-primary">
            New supplier
          </Link>
        }
      />

      <ListToolbar
        clearHref={anyFilter ? suppliersHref(sorted) : null}
        search={
          <form action="/admin/suppliers" method="get" role="search" className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,13rem)_auto]">
            {filters.country ? <input type="hidden" name="country" value={filters.country} /> : null}
            {filters.has.length > 0 ? <input type="hidden" name="has" value={contactFiltersParam(filters.has)} /> : null}
            {filters.scam ? <input type="hidden" name="scam" value={filters.scam} /> : null}
            {filters.priority ? <input type="hidden" name="priority" value={filters.priority} /> : null}
            {filters.sort !== "name" ? <input type="hidden" name="sort" value={filters.sort} /> : null}
            {filters.dir === "desc" ? <input type="hidden" name="dir" value="desc" /> : null}
            <div className="relative min-w-0">
              <label htmlFor="supplier-search" className="sr-only">
                Search by name
              </label>
              <SearchIcon />
              <input
                id="supplier-search"
                name="q"
                type="search"
                defaultValue={filters.q}
                maxLength={100}
                placeholder="Search by name"
                className={`${searchInput} pr-3 pl-10`}
              />
            </div>
            <div className="flex min-w-0 gap-2 sm:contents">
              <div className="min-w-0 flex-1">
                <label htmlFor="supplier-city" className="sr-only">
                  City
                </label>
                <select id="supplier-city" name="city" defaultValue={filters.city} className={`${searchInput} px-3`}>
                  <option value="">All cities</option>
                  {cities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn btn-secondary shrink-0 rounded-lg">
                Show
              </button>
            </div>
          </form>
        }
        filters={
          <>
            <FilterMenu label="Sort" groupLabel="Sort the list" value={supplierSortLabel(filters.sort, filters.dir)} narrowed={false} options={sortOptions(filters)} />
            <FilterMenu
              label="Priority"
              groupLabel="Filter by priority"
              value={filters.priority === "" ? "All" : PRIORITY_FILTER_LABELS[filters.priority]}
              narrowed={filters.priority !== ""}
              options={priorityOptions}
            />
            <FilterMenu
              label="Country"
              groupLabel="Filter by country"
              value={filters.country || "All"}
              narrowed={filters.country !== ""}
              options={[{ value: "", label: "All countries" }, ...countries.map((value) => ({ value, label: value }))].map((option) => ({
                href: suppliersHref({ ...filters, country: option.value, city: "", page: 1 }),
                label: option.label,
                active: filters.country === option.value,
              }))}
            />
            <FilterMenu
              label="Contact"
              groupLabel="Filter by contact"
              multi
              hint={CONTACT_FILTER_HINT}
              value={contactSummary(filters.has)}
              narrowed={filters.has.length > 0}
              options={[
                { href: suppliersHref({ ...filters, has: [], page: 1 }), label: "Any", active: filters.has.length === 0 },
                ...CONTACT_FILTERS.map((filter) => ({
                  href: suppliersHref({ ...filters, has: toggleContactFilter(filters.has, filter), page: 1 }),
                  label: CONTACT_FILTER_LABELS[filter],
                  active: filters.has.includes(filter),
                })),
              ]}
            />
            <FilterMenu
              label="Scam"
              groupLabel="Filter by scam companies"
              value={SCAM_FILTER_SUMMARY[filters.scam]}
              narrowed={filters.scam !== ""}
              options={(["", ...SCAM_FILTERS] as ScamFilter[]).map((scam) => ({
                href: suppliersHref({ ...filters, scam, page: 1 }),
                label: SCAM_FILTER_LABELS[scam],
                active: filters.scam === scam,
              }))}
            />
          </>
        }
      />

      {rows.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          {anyFilter ? "No suppliers match these filters." : "There are no suppliers yet. Add the first one."}
        </p>
      ) : (
        <>
          <ListSummary actions={canView(access, "exports") && <ExportLinks listHref={suppliersHref({ ...filters, page: 1 })} total={total} noun="suppliers" />}>
            Showing {from + 1}–{from + rows.length} of {total} {total === 1 ? "supplier" : "suppliers"}
          </ListSummary>
          <div className="admin-table-wrap">
            <table className="w-full min-w-0 border-collapse text-left">
              <caption className="sr-only">Suppliers, sorted by {supplierSortLabel(filters.sort, filters.dir)}</caption>
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <SortHeading filters={filters} column="name" className={headCell} />
                  <SortHeading filters={filters} column="priority" className={headCell} />
                  <th scope="col" className={`${headCell} hidden md:table-cell`}>
                    What they make
                  </th>
                  <th scope="col" className={`${headCell} text-right`}>
                    Purchases
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {rows.map((row) => (
                  <tr key={row.id} className={row.is_scam ? "bg-red-50 hover:bg-red-100/70" : "hover:bg-slate-50"}>
                    <td className={`${cell} min-w-0 [overflow-wrap:anywhere]`}>
                      {row.is_scam ? (
                        <span className="mr-2 align-middle">
                          <ScamBadge />
                        </span>
                      ) : null}
                      <Link href={`/admin/suppliers/${row.id}`} className="font-semibold text-navy underline underline-offset-4 hover:text-navy/80">
                        {row.name}
                      </Link>
                      <span className="mt-1 block text-xs text-slate-600">{buyerPlace({ location: row.location, city: row.city, state: "" }, row.country)}</span>
                    </td>
                    <td className={cell}>
                      {row.priority ? (
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${PRIORITY_BADGE[row.priority]}`}>{BUYER_PRIORITY_LABELS[row.priority]}</span>
                      ) : (
                        <span className="text-slate-500">–</span>
                      )}
                    </td>
                    <td className={`${cell} hidden min-w-0 [overflow-wrap:anywhere] md:table-cell`}>{row.makes || "–"}</td>
                    <td className={`${cell} text-right tabular-nums`}>{purchaseCount.get(row.id) ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={suppliersHref({ ...filters, page: page - 1 })} rel="prev" className="btn btn-secondary">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm font-semibold text-slate-700">
            Page {page} of {pages}
          </p>
          {page < pages ? (
            <Link href={suppliersHref({ ...filters, page: page + 1 })} rel="next" className="btn btn-secondary">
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
