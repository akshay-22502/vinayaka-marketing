import type { Metadata } from "next";
import Link from "next/link";
import { QuoteStateBadge } from "@/components/portal/QuoteStateBadge";
import { todayInIndia } from "@/lib/admin/quotations";
import { formatDate } from "@/lib/format";
import { listPortalQuotes } from "@/lib/portal/quote-server";
import { requirePortal } from "@/lib/portal/session";

export const metadata: Metadata = { title: "Quotations" };

/** The company's quotations, newest first. */
export default async function PortalQuotesPage() {
  const { current } = await requirePortal();
  const quotes = await listPortalQuotes(current.buyer_id);
  const today = todayInIndia();

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Quotations</h1>
      <p className="mt-1 text-slate-600">Every quotation we have sent to {current.company}.</p>
      {quotes.length === 0 ? (
        <p className="mt-6 rounded-lg border border-slate-200 bg-white p-4 text-slate-700">No quotations yet. When we send you one, it appears here and you get an email.</p>
      ) : (
        <ul className="mt-6 divide-y divide-slate-200 border-y border-slate-200 bg-white">
          {quotes.map((quote) => (
            <li key={quote.id}>
              <Link href={`/portal/quotes/${quote.id}`} className="flex flex-wrap items-center justify-between gap-2 px-2 py-4 hover:bg-slate-50">
                <span>
                  <span className="block font-semibold text-navy">{quote.quote_number}</span>
                  <span className="block text-sm text-slate-600">
                    {formatDate(quote.quote_date)}
                    {quote.valid_until ? ` · valid until ${formatDate(quote.valid_until)}` : ""}
                    {quote.port_of_discharge ? ` · to ${quote.port_of_discharge}` : ""}
                  </span>
                </span>
                <QuoteStateBadge quote={quote} today={today} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
