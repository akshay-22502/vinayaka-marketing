import type { Metadata } from "next";
import Link from "next/link";
import { CopyTextButton } from "@/components/admin/CopyTextButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { NoteDeleteButton } from "@/components/admin/NoteDeleteButton";
import { PageHeader } from "@/components/admin/PageHeader";
import { PriceRateFields } from "@/components/admin/PriceRateFields";
import type { QuotationProductOption } from "@/components/admin/QuotationFields";
import { canEdit } from "@/lib/admin/access";
import { PORT_COLUMNS, type PortRow } from "@/lib/admin/ports";
import {
  PRICE_RATE_COLUMNS,
  ageText,
  changeText,
  daysBetween,
  latestRates,
  newestFirst,
  priceText,
  rateProduct,
  ratesMessage,
  termsText,
  type PriceRateRow,
} from "@/lib/admin/prices";
import { todayInIndia } from "@/lib/admin/quotations";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { formatDate } from "@/lib/format";
import { deletePriceRate, savePriceRates } from "./actions";

export const metadata: Metadata = { title: "Price tracker" };

const LIST_HREF = "/admin/prices";
/** Rates kept on the page: enough for months of daily entries. */
const ROW_LIMIT = 2000;
/** History shown per page load. */
const HISTORY_DAYS = 60;
const editToggle = "inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm font-semibold text-navy hover:bg-slate-100";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function ChangeBadge({ change, currency }: { change: number | null; currency: string }) {
  if (change === null) return <span className="text-sm text-slate-600">First rate</span>;
  const arrow = change > 0 ? "▲ " : change < 0 ? "▼ " : "";
  return (
    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-sm font-semibold text-slate-800">
      {arrow}
      {changeText(change, currency)}
    </span>
  );
}

export default async function PricesPage({ searchParams }: Props) {
  const { supabase, access } = await requireAdmin("prices", "view");
  const editable = canEdit(access, "prices");
  const query = await searchParams;
  const productFilter = typeof query.product === "string" && UUID_PATTERN.test(query.product) ? query.product : "";
  const today = todayInIndia();

  const [rates, products, grades, ports] = await Promise.all([
    supabase.from("price_rates").select(PRICE_RATE_COLUMNS).order("rate_date", { ascending: false }).order("created_at", { ascending: false }).limit(ROW_LIMIT),
    supabase.from("products").select("id, name, sort_order, categories(name, sort_order)").order("name"),
    supabase.from("spec_models").select("id, product_id, code, sort_order").order("sort_order"),
    supabase.from("ports").select(PORT_COLUMNS).order("sort_order").order("country").order("name"),
  ]);
  if (rates.error) throw new Error(`Could not load the rates: ${rates.error.message}`);
  if (products.error) throw new Error(`Could not load products: ${products.error.message}`);
  if (grades.error) throw new Error(`Could not load grades: ${grades.error.message}`);
  if (ports.error) throw new Error(`Could not load ports: ${ports.error.message}`);

  const gradesOf = new Map<string, { id: string; code: string }[]>();
  for (const grade of (grades.data ?? []) as { id: string; product_id: string; code: string }[]) {
    gradesOf.set(grade.product_id, [...(gradesOf.get(grade.product_id) ?? []), { id: grade.id, code: grade.code }]);
  }
  type ProductRow = { id: string; name: string; sort_order: number; categories: { name: string; sort_order: number } | null };
  const productOptions: QuotationProductOption[] = ((products.data ?? []) as unknown as ProductRow[])
    .sort((a, b) => (a.categories?.sort_order ?? 0) - (b.categories?.sort_order ?? 0) || a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((product) => ({ id: product.id, name: product.name, category: product.categories?.name ?? "", grades: gradesOf.get(product.id) ?? [] }));
  const portRows = (ports.data ?? []) as PortRow[];

  const allRates = (rates.data ?? []) as PriceRateRow[];
  const shown = productFilter ? allRates.filter((rate) => rate.product_id === productFilter) : allRates;
  const latest = latestRates(shown);
  const message = latest.length ? ratesMessage(latest, today, formatDate) : "";
  const history = shown.filter((rate) => daysBetween(rate.rate_date, today) <= HISTORY_DAYS).sort(newestFirst);
  const historyDays = [...new Set(history.map((rate) => rate.rate_date))];
  const productsWithRates = productOptions.filter((product) => allRates.some((rate) => rate.product_id === product.id));

  return (
    <>
      <PageHeader
        title="Price tracker"
        intro="Today's rate for each product, entered daily, so you can give a buyer the latest price. Each day is kept, so you can see how a rate moved."
      />

      {productsWithRates.length > 1 || productFilter ? (
        <form method="get" className="mt-6 flex max-w-2xl flex-wrap items-end gap-3">
          <div>
            <label htmlFor="price-filter" className="text-sm font-semibold text-slate-800">
              Show product
            </label>
            <select id="price-filter" name="product" defaultValue={productFilter} className="mt-1.5 block min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-base">
              <option value="">All products</option>
              {productsWithRates.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-secondary">
            Show
          </button>
          {productFilter ? (
            <Link href={LIST_HREF} className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4">
              Show all
            </Link>
          ) : null}
        </form>
      ) : null}

      <section aria-labelledby="latest-heading" className="mt-8 max-w-3xl">
        <h2 id="latest-heading" className="text-lg font-semibold text-navy">
          Latest rates <span className="text-base font-normal text-slate-600">({latest.length})</span>
        </h2>
        {latest.length === 0 ? (
          <p className="mt-3 text-slate-600">No rates yet. Add today&apos;s rates below.</p>
        ) : (
          <>
            <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {latest.map(({ rate, change }) => {
                const age = daysBetween(rate.rate_date, today);
                return (
                  <li key={rate.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4">
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="font-semibold text-slate-900">{rateProduct(rate)}</p>
                      <p className="text-slate-800">
                        <span className="text-lg font-semibold">{priceText(rate)}</span>
                        {termsText(rate) ? <span className="ml-2 text-slate-600">{termsText(rate)}</span> : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <ChangeBadge change={change} currency={rate.currency} />
                      <span className={age > 0 ? "font-semibold text-orange-800" : "text-slate-600"}>
                        {ageText(rate.rate_date, today)}
                        {age > 1 ? ` (${formatDate(rate.rate_date)})` : ""}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">Send these rates</h3>
                <CopyTextButton text={message} label="Copy rates" copiedLabel="Copied. Paste in WhatsApp" />
              </div>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-slate-800">{message}</pre>
            </div>
          </>
        )}
      </section>

      {editable ? (
        <section aria-labelledby="add-rate-heading" className="mt-10 max-w-2xl rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h2 id="add-rate-heading" className="font-semibold text-slate-900">
            Add today&apos;s rates
          </h2>
          <div className="mt-4">
            <EntityForm key={`new-${allRates.length}-${allRates[0]?.id ?? "none"}`} action={savePriceRates} listHref={LIST_HREF} submitLabel="Save rates">
              <PriceRateFields products={productOptions} ports={portRows} today={today} />
            </EntityForm>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="history-heading" className="mt-10 max-w-3xl">
        <h2 id="history-heading" className="text-lg font-semibold text-navy">
          History <span className="text-base font-normal text-slate-600">(last {HISTORY_DAYS} days)</span>
        </h2>
        {historyDays.length === 0 ? (
          <p className="mt-3 text-slate-600">Nothing yet.</p>
        ) : (
          historyDays.map((day) => (
            <div key={day} className="mt-5">
              <h3 className="font-semibold text-slate-800">{formatDate(day)}</h3>
              <ul className="mt-2 space-y-2">
                {history
                  .filter((rate) => rate.rate_date === day)
                  .map((rate) => (
                    <li key={rate.id} className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <p className="text-slate-900">
                            <span className="font-semibold">{rateProduct(rate)}</span>: {priceText(rate)}
                            {termsText(rate) ? ` ${termsText(rate)}` : ""}
                          </p>
                          {rate.notes ? <p className="text-sm text-slate-600">{rate.notes}</p> : null}
                        </div>
                        {editable ? <NoteDeleteButton id={rate.id} action={deletePriceRate} noun="rate" /> : null}
                      </div>
                      {editable ? (
                        <details className="mt-1">
                          <summary className={editToggle}>Edit</summary>
                          <div className="mt-3">
                            <EntityForm key={`${rate.id}-${rate.price}-${rate.rate_date}`} action={savePriceRates} id={rate.id} listHref={LIST_HREF}>
                              <PriceRateFields products={productOptions} ports={portRows} today={today} rate={rate} />
                            </EntityForm>
                          </div>
                        </details>
                      ) : null}
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </>
  );
}
