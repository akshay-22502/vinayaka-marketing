import type { Metadata } from "next";
import Link from "next/link";
import { QuoteStateBadge } from "@/components/portal/QuoteStateBadge";
import { todayInIndia } from "@/lib/admin/quotations";
import { formatDate, formatDateIst } from "@/lib/format";
import { listPortalQuotes } from "@/lib/portal/quote-server";
import { categoryNames, listPortalRequests } from "@/lib/portal/request-server";
import { portalRequestStatusLabel } from "@/lib/portal/requests";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";

export const metadata: Metadata = { title: "Quotations" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The company's quotations and quote requests, newest first. */
export default async function PortalQuotesPage({ searchParams }: Props) {
  const { current } = await requirePortal();
  const [quotes, requests, names, query] = await Promise.all([listPortalQuotes(current.buyer_id), listPortalRequests(current.buyer_id), categoryNames(), searchParams]);
  const today = todayInIndia();
  const canRequest = portalCan(current.role, "request_quotes");

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Quotations</h1>
      <p className="mt-1 text-slate-600">Every quotation we have sent to {current.company}.</p>
      {query.requested === "1" ? (
        <p role="status" className="mt-4 rounded-md border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
          Thank you, your quote request was sent. We will send the quotation here and by email.
        </p>
      ) : null}
      {canRequest ? (
        <div className="mt-4">
          <Link href="/portal/quotes/request" className="btn btn-primary">
            Ask for a quote
          </Link>
        </div>
      ) : null}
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

      {requests.length > 0 ? (
        <section aria-labelledby="requests-heading" className="mt-10">
          <h2 id="requests-heading" className="text-lg font-semibold text-navy">
            Your quote requests
          </h2>
          <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200 bg-white">
            {requests.map((request) => {
              const products = request.categories.map((slug) => names.get(slug) ?? slug).join(", ");
              return (
                <li key={request.id} className="px-2 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{formatDateIst(request.created_at)}</span>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{portalRequestStatusLabel(request.status)}</span>
                  </div>
                  {products ? <p className="mt-1 text-sm text-slate-700">{products}</p> : null}
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-slate-600 [overflow-wrap:anywhere]">{request.message}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    By {request.requested_by}
                    {request.project_location ? ` · to ${request.project_location}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
