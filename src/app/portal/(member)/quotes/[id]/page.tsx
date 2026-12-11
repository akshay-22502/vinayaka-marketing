import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QuoteAnswerForm } from "@/components/portal/QuoteAnswerForm";
import { QuoteStateBadge } from "@/components/portal/QuoteStateBadge";
import {
  incotermText,
  itemTitle,
  lineAmount,
  moneyText,
  quantityText,
  quotationSums,
  taxLabel,
  termLines,
  todayInIndia,
  unitPriceText,
} from "@/lib/admin/quotations";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { formatDate, formatDateTimeIst } from "@/lib/format";
import { loadPortalQuote } from "@/lib/portal/quote-server";
import { canAnswerQuote } from "@/lib/portal/quotes";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";

export const metadata: Metadata = { title: "Quotation" };

type Props = { params: Promise<{ id: string }> };

/** One quotation: products, totals and terms, the PDF, and (for an Owner or Buyer) the answer form. */
export default async function PortalQuotePage({ params }: Props) {
  const { current } = await requirePortal();
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const found = await loadPortalQuote(current.buyer_id, id);
  if (!found) notFound();
  const { quote, items } = found;
  const today = todayInIndia();
  const sums = quotationSums(items, quote.tax_percent);
  const delivery = incotermText(quote) || quote.delivery_terms;
  const terms = termLines(quote.terms);
  const canAnswer = canAnswerQuote(quote, today) && portalCan(current.role, "act_on_quotes");

  const facts: [string, string][] = (
    [
      ["Date", formatDate(quote.quote_date)],
      ["Valid until", quote.valid_until ? formatDate(quote.valid_until) : ""],
      ["Delivery", delivery],
      ["Payment", quote.payment_terms],
      ["Production time", quote.production_time],
      ["Delivery time", quote.delivery_time],
    ] as [string, string][]
  ).filter(([, value]) => value);

  return (
    <div className="max-w-3xl">
      <Link href="/portal/quotes" className="text-sm font-semibold text-navy underline underline-offset-4">
        All quotations
      </Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">{quote.quote_number}</h1>
        <QuoteStateBadge quote={quote} today={today} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={`/portal/quotes/${quote.id}/pdf?download=1`} className="btn btn-primary">
          Download PDF
        </a>
        <a href={`/portal/quotes/${quote.id}/pdf`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
          Open PDF
        </a>
        {portalCan(current.role, "request_quotes") ? (
          <Link href={`/portal/quotes/request?from=${quote.id}`} className="btn btn-secondary">
            Request again
          </Link>
        ) : null}
      </div>

      {quote.buyer_response ? (
        <p role="status" className="mt-4 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 [overflow-wrap:anywhere]">
          {quote.buyer_response === "accepted" ? "Accepted" : "Changes asked"} by {quote.buyer_response_by}
          {quote.buyer_response_at ? ` on ${formatDateTimeIst(quote.buyer_response_at)}` : ""}.
          {quote.buyer_comment ? <span className="mt-1 block whitespace-pre-wrap text-slate-700">{quote.buyer_comment}</span> : null}
          {quote.buyer_response === "accepted" ? <span className="mt-1 block">We will contact you to confirm the order.</span> : <span className="mt-1 block">We will send you a revised quotation.</span>}
        </p>
      ) : null}

      <section aria-labelledby="products-heading" className="mt-8">
        <h2 id="products-heading" className="text-lg font-semibold text-navy">
          Products
        </h2>
        <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200 bg-white">
          {items.map((item) => (
            <li key={item.id} className="px-2 py-4">
              <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{itemTitle(item)}</p>
              {item.specification ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700 [overflow-wrap:anywhere]">{item.specification}</p> : null}
              <p className="mt-1 text-sm text-slate-700">
                {quantityText(Number(item.quantity_sqm), quote.currency)} m² × {quote.currency} {unitPriceText(Number(item.price_per_sqm), quote.currency)} per m² ={" "}
                <strong className="text-slate-900">{moneyText(lineAmount(item), quote.currency)}</strong>
              </p>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 text-right">
          {sums.tax !== null ? (
            <>
              <div>
                <dt className="inline text-slate-600">Amount: </dt>
                <dd className="inline font-semibold">{moneyText(sums.amount, quote.currency)}</dd>
              </div>
              <div>
                <dt className="inline text-slate-600">{taxLabel(quote.currency, quote.tax_percent ?? 0)}: </dt>
                <dd className="inline font-semibold">{moneyText(sums.tax, quote.currency)}</dd>
              </div>
            </>
          ) : null}
          <div className="text-lg">
            <dt className="inline text-slate-700">Total: </dt>
            <dd className="inline font-bold text-navy">{moneyText(sums.total, quote.currency)}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="terms-heading" className="mt-8">
        <h2 id="terms-heading" className="text-lg font-semibold text-navy">
          Terms
        </h2>
        <dl className="mt-3 divide-y divide-slate-200 border-y border-slate-200 bg-white">
          {facts.map(([label, value]) => (
            <div key={label} className="grid gap-1 px-2 py-3 sm:grid-cols-3">
              <dt className="text-sm font-semibold text-slate-700">{label}</dt>
              <dd className="text-slate-900 [overflow-wrap:anywhere] sm:col-span-2">{value}</dd>
            </div>
          ))}
        </dl>
        {terms.length > 0 ? (
          <ol className="mt-4 list-decimal space-y-1 pl-6 text-sm text-slate-700">
            {terms.map((term, index) => (
              <li key={index}>{term}</li>
            ))}
          </ol>
        ) : null}
      </section>

      {canAnswer ? (
        <section aria-labelledby="answer-heading" className="mt-10">
          <h2 id="answer-heading" className="text-lg font-semibold text-navy">
            Your answer
          </h2>
          <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
            <QuoteAnswerForm id={quote.id} />
          </div>
        </section>
      ) : quote.status === "sent" && !portalCan(current.role, "act_on_quotes") ? (
        <p className="mt-8 text-sm text-slate-600">An Owner or Buyer in your team can accept this quotation or ask for changes.</p>
      ) : null}
    </div>
  );
}
