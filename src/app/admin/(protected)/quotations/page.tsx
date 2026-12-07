import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { QuotationStatusBadge } from "@/components/admin/QuotationStatusBadge";
import { clampPage, pageCount, rangeForPage } from "@/lib/admin/quote-filters";
import {
  QUOTATION_COLUMNS,
  QUOTATION_STATUSES,
  QUOTATION_STATUS_LABELS,
  moneyText,
  parseQuotationFilters,
  quantityText,
  quotationSums,
  quotationsHref,
  type QuotationRow,
} from "@/lib/admin/quotations";
import { requireAdmin } from "@/lib/admin/require-admin";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Quote maker" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const pill = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold";
const pillIdle = "border-slate-300 bg-white text-slate-800 hover:bg-slate-100";
const pillActive = "border-navy bg-navy text-white";

export default async function QuotationsPage({ searchParams }: Props) {
  const { supabase } = await requireAdmin();
  const filters = parseQuotationFilters(await searchParams);

  let countQuery = supabase.from("sales_quotations").select("id", { count: "exact", head: true });
  if (filters.status) countQuery = countQuery.eq("status", filters.status);
  const counted = await countQuery;
  if (counted.error) throw new Error(`Could not count quotations: ${counted.error.message}`);
  const total = counted.count ?? 0;
  const page = clampPage(filters.page, total);
  const pages = pageCount(total);
  const { from, to } = rangeForPage(page);

  let listQuery = supabase.from("sales_quotations").select(QUOTATION_COLUMNS).order("created_at", { ascending: false }).order("id").range(from, to);
  if (filters.status) listQuery = listQuery.eq("status", filters.status);
  const listed = await listQuery;
  if (listed.error) throw new Error(`Could not load quotations: ${listed.error.message}`);
  const quotes = (listed.data ?? []) as unknown as QuotationRow[];

  return (
    <>
      <PageHeader
        title="Quote maker"
        intro="Make a quotation for a buyer: product, quantity, price per m² and payment terms. Download it as a PDF with the product's description and applications."
        action={
          <Link href="/admin/quotations/new" className="btn btn-primary">
            New quotation
          </Link>
        }
      />

      <div role="group" aria-label="Filter by status" className="mt-6 flex flex-wrap items-center gap-2">
        <Link href={quotationsHref({ status: null })} aria-current={filters.status === null ? "true" : undefined} className={`${pill} ${filters.status === null ? pillActive : pillIdle}`}>
          All
        </Link>
        {QUOTATION_STATUSES.map((status) => (
          <Link
            key={status}
            href={quotationsHref({ status })}
            aria-current={filters.status === status ? "true" : undefined}
            className={`${pill} ${filters.status === status ? pillActive : pillIdle}`}
          >
            {QUOTATION_STATUS_LABELS[status]}
          </Link>
        ))}
      </div>

      {quotes.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
          {filters.status ? (
            <p>No quotations with this status.</p>
          ) : (
            <>
              <p className="font-semibold text-slate-900">No quotations yet.</p>
              <p className="mt-1">
                <Link href="/admin/quotations/new" className="font-semibold text-navy underline underline-offset-4">
                  Make the first one
                </Link>
                : pick the company and product, type the quantity and price, then download the PDF.
              </p>
            </>
          )}
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {quotes.map((quote) => {
            const sums = quotationSums(quote);
            return (
              <li key={quote.id} className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link href={`/admin/quotations/${quote.id}`} className="min-w-0 text-base font-semibold text-navy underline-offset-4 hover:underline [overflow-wrap:anywhere]">
                    {quote.company}
                  </Link>
                  <QuotationStatusBadge status={quote.status} />
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  {[quote.product_name, quote.grade].filter(Boolean).join(" · ")} · {quantityText(Number(quote.quantity_sqm), quote.currency)} m²
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {quote.quote_number} · {formatDate(quote.quote_date)} ·{" "}
                  <span className="font-semibold tabular-nums text-slate-900">{moneyText(sums.total, quote.currency)}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`/admin/quotations/${quote.id}/pdf?download=1`} className="btn btn-primary">
                    Download PDF
                  </a>
                  <Link href={`/admin/quotations/${quote.id}`} className="btn btn-secondary">
                    Open
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={quotationsHref({ ...filters, page: page - 1 })} rel="prev" className="btn btn-secondary">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm font-semibold text-slate-700">
            Page {page} of {pages}
          </p>
          {page < pages ? (
            <Link href={quotationsHref({ ...filters, page: page + 1 })} rel="next" className="btn btn-secondary">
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
