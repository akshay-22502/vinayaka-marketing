import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { ComparisonStatusBadge, QuoteStatusBadge } from "@/components/admin/SupplierQuoteBadges";
import { CONTAINER_TYPE_LABELS, formatMoney, formatQuantity, type ContainerType } from "@/lib/admin/purchases";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import {
  COMPARE_CURRENCIES,
  COMPARISON_COLUMNS,
  COMPARISON_STATUSES,
  COMPARISON_STATUS_LABELS,
  CURRENCY_NAMES,
  MEETS_STANDARD_LABELS,
  PRICE_BASIS_LABELS,
  QUOTE_COLUMNS,
  TEST_REPORT_LABELS,
  deliveryText,
  formatUnitPrice,
  perUsd,
  rankQuotes,
  rollSizeText,
  todayInIndia,
  type ComparisonRow,
  type MeetsStandard,
  type QuotePriceBasis,
  type QuoteRow,
  type RankedQuote,
  type TestReport,
} from "@/lib/admin/supplier-quotes";
import { formatDate } from "@/lib/format";
import { deleteComparison, saveComparison } from "../actions";

type Props = { params: Promise<{ id: string }> };

type Option = { value: string; label: string };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New comparison" : "Compare supplier quotes" };
}

const rateText = (value: number | string | null | undefined) => (value === null || value === undefined ? "" : String(value));

function ComparisonFields({ comparison, products }: { comparison: ComparisonRow | null; products: Option[] }) {
  return (
    <div key={comparison?.updated_at ?? "new"} className="space-y-6">
      <Field
        label="What is being quoted"
        name="title"
        required
        maxLength={200}
        defaultValue={comparison?.title}
        hint="One product and size per comparison, for example HDPE geomembrane 1.5 mm, 8 m × 140 m."
      />
      <Field label="Catalogue product" name="product_id" type="select" options={products} defaultValue={comparison?.product_id ?? ""} hint="Optional. Used when a quote starts a purchase." />
      <Field label="Standard" name="standard" maxLength={200} defaultValue={comparison?.standard} hint="For example GRI-GM13." />
      <Field
        label="What you asked for"
        name="specification"
        type="textarea"
        rows={4}
        maxLength={3000}
        spellCheck
        defaultValue={comparison?.specification}
        hint="Thickness, roll size, quantity, delivery port, test reports..."
      />
      <Field
        label="Quantity needed (m²)"
        name="quantity_sqm"
        inputMode="decimal"
        maxLength={20}
        defaultValue={rateText(comparison?.quantity_sqm)}
        hint="Optional. Shows what the whole order would cost from each supplier."
      />
      <Field
        label="Compare prices in"
        name="currency"
        type="select"
        options={COMPARE_CURRENCIES.map((value) => ({ value, label: CURRENCY_NAMES[value] }))}
        defaultValue={comparison?.currency ?? "USD"}
      />
      <fieldset className="rounded-lg border border-slate-300 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-800">Exchange rates: how much is 1 US dollar</legend>
        <p className="text-sm text-slate-600">Quotes in other currencies are turned into the comparison currency with these. Fill in the ones your quotes use.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="1 USD in INR" name="usd_inr" inputMode="decimal" maxLength={20} defaultValue={rateText(comparison?.usd_inr)} placeholder="for example 84.5" />
          <Field label="1 USD in CNY" name="usd_cny" inputMode="decimal" maxLength={20} defaultValue={rateText(comparison?.usd_cny)} placeholder="for example 7.2" />
          <Field label="1 USD in AED" name="usd_aed" inputMode="decimal" maxLength={20} defaultValue={rateText(comparison ? comparison.usd_aed : "3.6725")} />
          <Field label="1 USD in EUR" name="usd_eur" inputMode="decimal" maxLength={20} defaultValue={rateText(comparison?.usd_eur)} placeholder="for example 0.92" />
        </div>
      </fieldset>
      <Field
        label="Status"
        name="status"
        type="select"
        options={COMPARISON_STATUSES.map((value) => ({ value, label: COMPARISON_STATUS_LABELS[value] }))}
        defaultValue={comparison?.status ?? "open"}
      />
      <Field label="Notes" name="notes" type="textarea" rows={3} maxLength={5000} spellCheck defaultValue={comparison?.notes} />
    </div>
  );
}

async function productOptions(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"]): Promise<Option[]> {
  const products = await supabase.from("products").select("id, name").order("name");
  if (products.error) throw new Error(`Could not load products: ${products.error.message}`);
  return [{ value: "", label: "None" }, ...((products.data ?? []) as { id: string; name: string }[]).map((product) => ({ value: product.id, label: product.name }))];
}

/** "US$1.20 per kg" as the supplier wrote it. */
function asQuoted(quote: QuoteRow): string {
  const basis = PRICE_BASIS_LABELS[quote.price_basis as QuotePriceBasis] ?? quote.price_basis;
  return `${formatUnitPrice(Number(quote.unit_price), quote.currency)} ${basis}`;
}

function percentText(value: number): string {
  return `+${new Intl.NumberFormat("en-IN", { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value)}%`;
}

const tag = "inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800";

/** One quote as a card in the ranking: the price first, then what else decides. */
function QuoteCard({ entry, comparison }: { entry: RankedQuote<QuoteRow>; comparison: ComparisonRow }) {
  const { quote, sums, rank } = entry;
  const currency = comparison.currency;
  const isBest = rank === 1;
  const rejected = quote.status === "rejected";
  const delivery = deliveryText(quote);
  return (
    <li
      className={`rounded-lg border bg-white p-4 ${isBest ? "border-green-600 ring-1 ring-green-600" : "border-slate-200"} ${rejected ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {rank !== null ? `#${rank}` : rejected ? "Rejected" : "Not ranked yet"}
            {isBest ? <span className="ml-2 rounded bg-green-700 px-1.5 py-0.5 text-white">Best price</span> : null}
          </p>
          <h3 className="mt-1 text-base font-semibold text-slate-900 [overflow-wrap:anywhere]">
            <Link href={`/admin/supplier-quotes/${comparison.id}/quotes/${quote.id}`} className="text-navy underline underline-offset-4">
              {quote.suppliers?.name ?? "Supplier"}
            </Link>
          </h3>
          {quote.suppliers?.country ? <p className="text-sm text-slate-600">{quote.suppliers.country}</p> : null}
        </div>
        <QuoteStatusBadge status={quote.status} />
      </div>

      <div className="mt-3">
        {sums.totalPerSqm !== null ? (
          <p className="text-2xl font-bold tabular-nums text-navy">
            {formatUnitPrice(sums.totalPerSqm, currency)}
            <span className="text-base font-semibold text-slate-700"> / m²</span>
            {entry.aboveBest !== null && entry.aboveBest > 0.05 ? (
              <span className="ml-2 align-middle text-sm font-semibold text-red-700">{percentText(entry.aboveBest)}</span>
            ) : null}
          </p>
        ) : (
          <p className="text-base font-semibold text-slate-700">Price per m² not known yet</p>
        )}
        <p className="mt-0.5 text-sm text-slate-700">
          Quoted {asQuoted(quote)}
          {sums.extraPerSqm !== null && sums.quotedPerSqm !== null && sums.totalPerSqm !== null ? (
            <> · includes our extra cost of {formatUnitPrice(sums.totalPerSqm - sums.quotedPerSqm, currency)} / m²</>
          ) : null}
        </p>
        {sums.orderValue !== null ? (
          <p className="text-sm text-slate-700">
            Whole order: <span className="font-semibold tabular-nums">{formatMoney(sums.orderValue, currency, 0)}</span>
          </p>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {delivery ? <span className={tag}>{delivery}</span> : null}
        {quote.lead_time_days !== null ? (
          <span className={`${tag} ${entry.fastest ? "bg-green-100 text-green-900" : ""}`}>
            {quote.lead_time_days} days{entry.fastest ? " · fastest" : ""}
          </span>
        ) : null}
        {quote.meets_standard !== "unknown" ? (
          <span className={`${tag} ${quote.meets_standard === "yes" ? "bg-green-100 text-green-900" : quote.meets_standard === "no" ? "bg-red-100 text-red-900" : ""}`}>
            {comparison.standard || "Standard"}: {MEETS_STANDARD_LABELS[quote.meets_standard as MeetsStandard] ?? quote.meets_standard}
          </span>
        ) : null}
        {quote.test_report !== "unknown" ? <span className={tag}>{TEST_REPORT_LABELS[quote.test_report as TestReport] ?? quote.test_report}</span> : null}
        {quote.valid_until ? (
          <span className={`${tag} ${sums.expired ? "bg-red-100 text-red-900" : ""}`}>
            {sums.expired ? "Expired" : "Valid until"} {formatDate(quote.valid_until)}
          </span>
        ) : null}
      </div>
      {quote.payment_terms ? <p className="mt-2 text-sm text-slate-700">Payment: {quote.payment_terms}</p> : null}

      {sums.missing.length > 0 ? (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">To compare this quote fully, add: {sums.missing.join(", ")}.</p>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={`/admin/supplier-quotes/${comparison.id}/quotes/${quote.id}`} className="btn btn-secondary">
          Open quote
        </Link>
        {quote.purchase_id ? (
          <Link href={`/admin/purchases/${quote.purchase_id}`} className="btn btn-secondary">
            See the purchase
          </Link>
        ) : null}
      </div>
    </li>
  );
}

type Row = { label: string; values: ReactNode[]; best?: (number | null)[] };

/** Every quote in a column, every detail in a row. Scrolls sideways on a phone; the labels stay put. */
function SideBySide({ ranked, comparison }: { ranked: RankedQuote<QuoteRow>[]; comparison: ComparisonRow }) {
  const currency = comparison.currency;
  const price = (value: number | null) => (value === null ? "–" : formatUnitPrice(value, currency));
  const money = (value: number | null) => (value === null ? "–" : formatMoney(value, currency, 0));
  const lowest = (values: (number | null)[]) => {
    const numbers = values.filter((value): value is number => value !== null);
    return numbers.length > 1 ? Math.min(...numbers) : null;
  };
  const totals = ranked.map((entry) => (entry.quote.status === "rejected" ? null : entry.sums.totalPerSqm));
  const leads = ranked.map((entry) => (entry.quote.status === "rejected" ? null : entry.quote.lead_time_days));

  const rows: Row[] = [
    { label: `Total per m² (${currency})`, values: ranked.map((entry) => price(entry.sums.totalPerSqm)), best: totals },
    { label: `As quoted per m² (${currency})`, values: ranked.map((entry) => price(entry.sums.quotedPerSqm)) },
    { label: "Price as quoted", values: ranked.map((entry) => asQuoted(entry.quote)) },
    {
      label: "Our extra cost per container",
      values: ranked.map((entry) =>
        entry.quote.extra_cost_per_container !== null
          ? `${formatMoney(Number(entry.quote.extra_cost_per_container), entry.quote.currency, 0)}${entry.quote.extra_cost_note ? ` (${entry.quote.extra_cost_note})` : ""}`
          : "–",
      ),
    },
    { label: `Per roll (${currency})`, values: ranked.map((entry) => money(entry.sums.perRoll)) },
    { label: `Per container (${currency})`, values: ranked.map((entry) => money(entry.sums.perContainer)) },
    ...(comparison.quantity_sqm ? [{ label: `Whole order (${currency})`, values: ranked.map((entry) => money(entry.sums.orderValue)) }] : []),
    { label: "Delivery terms", values: ranked.map((entry) => deliveryText(entry.quote) || "–") },
    { label: "Lead time", values: ranked.map((entry) => (entry.quote.lead_time_days !== null ? `${entry.quote.lead_time_days} days` : "–")), best: leads },
    { label: "Payment terms", values: ranked.map((entry) => entry.quote.payment_terms || "–") },
    { label: "Minimum order", values: ranked.map((entry) => entry.quote.minimum_order || "–") },
    { label: "Roll size", values: ranked.map((entry) => rollSizeText(entry.quote) || "–") },
    {
      label: "Rolls per container",
      values: ranked.map((entry) =>
        entry.quote.rolls_per_container !== null ? `${entry.quote.rolls_per_container}${entry.quote.container_type ? ` (${CONTAINER_TYPE_LABELS[entry.quote.container_type as ContainerType] ?? entry.quote.container_type})` : ""}` : "–",
      ),
    },
    { label: "Weight", values: ranked.map((entry) => (entry.quote.weight_gsm !== null ? `${formatQuantity(Number(entry.quote.weight_gsm))} g/m²` : "–")) },
    { label: comparison.standard ? `Meets ${comparison.standard}` : "Meets the standard", values: ranked.map((entry) => MEETS_STANDARD_LABELS[entry.quote.meets_standard as MeetsStandard] ?? "–") },
    { label: "Test report", values: ranked.map((entry) => TEST_REPORT_LABELS[entry.quote.test_report as TestReport] ?? "–") },
    { label: "What they offer", values: ranked.map((entry) => entry.quote.product_offered || "–") },
    {
      label: "Quotation",
      values: ranked.map((entry) => [entry.quote.quote_number, entry.quote.quote_date ? formatDate(entry.quote.quote_date) : ""].filter(Boolean).join(", ") || "–"),
    },
    {
      label: "Valid until",
      values: ranked.map((entry) =>
        entry.quote.valid_until ? `${formatDate(entry.quote.valid_until)}${entry.sums.expired ? " (expired)" : ""}` : "–",
      ),
    },
    { label: "Status", values: ranked.map((entry) => <QuoteStatusBadge key={entry.quote.id} status={entry.quote.status} />) },
  ];

  const labelCell = "sticky left-0 z-10 w-36 min-w-36 bg-slate-50 px-3 py-2.5 text-left align-top text-xs font-semibold text-slate-700 sm:w-48 sm:min-w-48";
  const valueCell = "min-w-40 px-3 py-2.5 align-top text-sm text-slate-800 [overflow-wrap:anywhere]";

  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white" tabIndex={0} role="region" aria-label="Quotes side by side, scrolls sideways">
      <table className="border-collapse text-left">
        <caption className="sr-only">Quotes side by side, cheapest first</caption>
        <thead>
          <tr className="bg-slate-100">
            <th scope="col" className={`${labelCell} bg-slate-100`}>
              Supplier
            </th>
            {ranked.map((entry) => (
              <th key={entry.quote.id} scope="col" className={`${valueCell} font-semibold`}>
                <Link href={`/admin/supplier-quotes/${comparison.id}/quotes/${entry.quote.id}`} className="text-navy underline underline-offset-4">
                  {entry.rank !== null ? `#${entry.rank} ` : ""}
                  {entry.quote.suppliers?.name ?? "Supplier"}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white">
          {rows.map((row) => {
            const best = row.best ? lowest(row.best) : null;
            return (
              <tr key={row.label}>
                <th scope="row" className={labelCell}>
                  {row.label}
                </th>
                {row.values.map((value, index) => {
                  const isBest = best !== null && row.best?.[index] === best;
                  return (
                    <td key={ranked[index].quote.id} className={`${valueCell} ${isBest ? "bg-green-50 font-semibold text-green-900" : ""} tabular-nums`}>
                      {value}
                      {isBest ? <span className="sr-only"> (best)</span> : null}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function ComparisonPage({ params }: Props) {
  const { supabase } = await requireAdmin("supplier_quotes", "view");
  const { id } = await params;

  if (id === "new") {
    const products = await productOptions(supabase);
    return (
      <>
        <Link href="/admin/supplier-quotes" className="text-sm font-semibold text-navy underline underline-offset-4">
          All supplier quotes
        </Link>
        <div className="mt-3">
          <PageHeader title="New comparison" intro="What you asked suppliers to quote. After saving, add each supplier's quotation to it." />
        </div>
        <div className="mt-8 max-w-2xl">
          <EntityForm action={saveComparison} listHref="/admin/supplier-quotes" submitLabel="Save and add quotes">
            <ComparisonFields comparison={null} products={products} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const [comparisonResult, quotesResult, products] = await Promise.all([
    supabase.from("quote_comparisons").select(COMPARISON_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("supplier_quotes").select(QUOTE_COLUMNS).eq("comparison_id", id).order("created_at"),
    productOptions(supabase),
  ]);
  if (comparisonResult.error) throw new Error(`Could not load the comparison: ${comparisonResult.error.message}`);
  if (quotesResult.error) throw new Error(`Could not load the quotes: ${quotesResult.error.message}`);
  if (!comparisonResult.data) notFound();
  const comparison = comparisonResult.data as unknown as ComparisonRow;
  const quotes = (quotesResult.data ?? []) as unknown as QuoteRow[];
  const ranked = rankQuotes(quotes, comparison, todayInIndia());

  // Rates the quotes need and the comparison does not have yet.
  const missingRates = [...new Set([comparison.currency, ...quotes.map((quote) => quote.currency)])].filter(
    (code) => perUsd(code, comparison) === null,
  );
  const quantity = comparison.quantity_sqm ? Number(comparison.quantity_sqm) : null;

  return (
    <>
      <Link href="/admin/supplier-quotes" className="text-sm font-semibold text-navy underline underline-offset-4">
        All supplier quotes
      </Link>
      <div className="mt-3">
        <PageHeader
          title={comparison.title}
          intro={[comparison.standard, quantity ? `${formatQuantity(quantity)} m² needed` : "", `Prices in ${comparison.currency}`].filter(Boolean).join(" · ")}
          action={
            <Link href={`/admin/supplier-quotes/${comparison.id}/quotes/new`} className="btn btn-primary">
              Add a quote
            </Link>
          }
        />
        <p className="mt-2">
          <ComparisonStatusBadge status={comparison.status} />
        </p>
      </div>

      {comparison.specification ? (
        <p className="mt-4 max-w-3xl whitespace-pre-line rounded-lg bg-slate-50 p-4 text-sm text-slate-800">{comparison.specification}</p>
      ) : null}

      {missingRates.length > 0 ? (
        <p role="status" className="mt-4 max-w-3xl rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Add the exchange rate for {missingRates.join(", ")} under “Comparison details” below, so every quote can be turned into {comparison.currency}.
        </p>
      ) : null}

      <section id="compare" aria-labelledby="ranking-heading" className="mt-8 scroll-mt-20">
        <h2 id="ranking-heading" className="text-lg font-semibold text-navy">
          Cheapest first
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Ranked by the total price per m²: the supplier&rsquo;s price plus any extra cost per container you added to bring it to the same point (for example sea freight on an FOB quote).
        </p>
        {ranked.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
            No quotes yet.{" "}
            <Link href={`/admin/supplier-quotes/${comparison.id}/quotes/new`} className="font-semibold text-navy underline underline-offset-4">
              Add the first quote
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {ranked.map((entry) => (
              <QuoteCard key={entry.quote.id} entry={entry} comparison={comparison} />
            ))}
          </ul>
        )}
      </section>

      {ranked.length > 1 ? (
        <section aria-labelledby="side-heading" className="mt-10">
          <h2 id="side-heading" className="text-lg font-semibold text-navy">
            Side by side
          </h2>
          <p className="mt-1 text-sm text-slate-600">Green marks the lowest price and the shortest lead time. Swipe sideways to see every supplier.</p>
          <SideBySide ranked={ranked} comparison={comparison} />
        </section>
      ) : null}

      <section aria-labelledby="details-heading" className="mt-10 max-w-2xl">
        <details open={missingRates.length > 0} className="group rounded-lg border border-slate-200">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3">
            <h2 id="details-heading" className="text-lg font-semibold text-navy">
              Comparison details and exchange rates
            </h2>
          </summary>
          <div className="border-t border-slate-200 p-4">
            <EntityForm action={saveComparison} id={comparison.id} listHref="/admin/supplier-quotes">
              <ComparisonFields comparison={comparison} products={products} />
            </EntityForm>
            <DeleteButton id={comparison.id} name={comparison.title} noun="comparison" action={deleteComparison} listHref="/admin/supplier-quotes" />
          </div>
        </details>
      </section>
    </>
  );
}
