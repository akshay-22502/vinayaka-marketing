import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { ComparisonStatusBadge } from "@/components/admin/SupplierQuoteBadges";
import { clampPage, pageCount, rangeForPage } from "@/lib/admin/quote-filters";
import { requireAdmin } from "@/lib/admin/require-admin";
import {
  COMPARISON_COLUMNS,
  COMPARISON_STATUSES,
  COMPARISON_STATUS_LABELS,
  QUOTE_COLUMNS,
  comparisonsHref,
  formatUnitPrice,
  parseComparisonFilters,
  rankQuotes,
  todayInIndia,
  type ComparisonRow,
  type QuoteRow,
} from "@/lib/admin/supplier-quotes";

export const metadata: Metadata = { title: "Supplier quotes" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const pill = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold";
const pillIdle = "border-slate-300 bg-white text-slate-800 hover:bg-slate-100";
const pillActive = "border-navy bg-navy text-white";

export default async function SupplierQuotesPage({ searchParams }: Props) {
  const { supabase } = await requireAdmin();
  const filters = parseComparisonFilters(await searchParams);

  let countQuery = supabase.from("quote_comparisons").select("id", { count: "exact", head: true });
  if (filters.status) countQuery = countQuery.eq("status", filters.status);
  const counted = await countQuery;
  if (counted.error) throw new Error(`Could not count comparisons: ${counted.error.message}`);
  const total = counted.count ?? 0;
  const page = clampPage(filters.page, total);
  const pages = pageCount(total);
  const { from, to } = rangeForPage(page);

  let listQuery = supabase
    .from("quote_comparisons")
    .select(COMPARISON_COLUMNS)
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to);
  if (filters.status) listQuery = listQuery.eq("status", filters.status);
  const listed = await listQuery;
  if (listed.error) throw new Error(`Could not load comparisons: ${listed.error.message}`);
  const comparisons = (listed.data ?? []) as unknown as ComparisonRow[];

  const quotesOf = new Map<string, QuoteRow[]>();
  if (comparisons.length > 0) {
    const quotes = await supabase
      .from("supplier_quotes")
      .select(QUOTE_COLUMNS)
      .in(
        "comparison_id",
        comparisons.map((comparison) => comparison.id),
      );
    if (quotes.error) throw new Error(`Could not load quotes: ${quotes.error.message}`);
    for (const quote of (quotes.data ?? []) as unknown as QuoteRow[]) {
      const list = quotesOf.get(quote.comparison_id) ?? [];
      list.push(quote);
      quotesOf.set(quote.comparison_id, list);
    }
  }
  const today = todayInIndia();

  return (
    <>
      <PageHeader
        title="Supplier quotes"
        intro="Collect suppliers' quotations for the same product and compare them side by side, per square metre in one currency. Only you can see this."
        action={
          <Link href="/admin/supplier-quotes/new" className="btn btn-primary">
            New comparison
          </Link>
        }
      />

      <div role="group" aria-label="Filter by status" className="mt-6 flex flex-wrap items-center gap-2">
        <Link href={comparisonsHref({ status: null })} aria-current={filters.status === null ? "true" : undefined} className={`${pill} ${filters.status === null ? pillActive : pillIdle}`}>
          All
        </Link>
        {COMPARISON_STATUSES.map((status) => (
          <Link
            key={status}
            href={comparisonsHref({ status })}
            aria-current={filters.status === status ? "true" : undefined}
            className={`${pill} ${filters.status === status ? pillActive : pillIdle}`}
          >
            {COMPARISON_STATUS_LABELS[status]}
          </Link>
        ))}
      </div>

      {comparisons.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
          {filters.status ? (
            <p>No comparisons with this status.</p>
          ) : (
            <>
              <p className="font-semibold text-slate-900">No comparisons yet.</p>
              <p className="mt-1">
                Start one for each product you asked suppliers to quote, for example “HDPE geomembrane 1.5 mm, GRI-GM13, 8 m × 140 m”. Then add each supplier’s quotation to it.
              </p>
            </>
          )}
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {comparisons.map((comparison) => {
            const ranked = rankQuotes(quotesOf.get(comparison.id) ?? [], comparison, today);
            const best = ranked.find((entry) => entry.rank === 1);
            return (
              <li key={comparison.id}>
                <Link
                  href={`/admin/supplier-quotes/${comparison.id}`}
                  className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-navy/40 hover:bg-slate-50"
                >
                  <span className="flex flex-wrap items-start justify-between gap-2">
                    <span className="min-w-0 text-base font-semibold text-navy [overflow-wrap:anywhere]">{comparison.title}</span>
                    <ComparisonStatusBadge status={comparison.status} />
                  </span>
                  <span className="mt-1 block text-sm text-slate-600">
                    {ranked.length === 0 ? "No quotes yet" : `${ranked.length} ${ranked.length === 1 ? "quote" : "quotes"}`}
                  </span>
                  {best?.sums.totalPerSqm != null ? (
                    <span className="mt-2 block text-sm text-slate-800">
                      Best:{" "}
                      <span className="font-bold tabular-nums text-green-800">
                        {formatUnitPrice(best.sums.totalPerSqm, comparison.currency)} / m²
                      </span>{" "}
                      from {best.quote.suppliers?.name ?? "supplier"}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={comparisonsHref({ ...filters, page: page - 1 })} rel="prev" className="btn btn-secondary">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm font-semibold text-slate-700">
            Page {page} of {pages}
          </p>
          {page < pages ? (
            <Link href={comparisonsHref({ ...filters, page: page + 1 })} rel="next" className="btn btn-secondary">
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
