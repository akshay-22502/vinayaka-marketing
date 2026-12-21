import type { Metadata } from "next";
import { SupplierRateForm } from "@/components/supplier-portal/SupplierRateForm";
import { changeText } from "@/lib/admin/prices";
import { formatDateTimeIst } from "@/lib/format";
import {
  SUPPLIER_PRODUCT_COLUMNS,
  SUPPLIER_RATE_COLUMNS,
  STALE_AFTER_DAYS,
  ageInWords,
  daysSince,
  enteredByText,
  priceChange,
  ratesByProduct,
  supplierPriceText,
  supplierProductName,
  supplierTermsText,
  type SupplierProductRow,
  type SupplierRateRow,
} from "@/lib/supplier-portal/rates";
import { requireSupplierPortal } from "@/lib/supplier-portal/session";
import { saveSupplierRate } from "./actions";

export const metadata: Metadata = { title: "Your products and prices" };

/** History rows shown per product. */
const HISTORY_ROWS = 20;

/**
 * The supplier's products (picked by TerraTechBharat) with the current price, when it was last
 * updated, a form for a new price and the price history. Read with the person's own session, so
 * row level security only returns their supplier's rows.
 */
export default async function SupplierProductsPage() {
  const { supabase, current } = await requireSupplierPortal();
  const [products, rates] = await Promise.all([
    supabase.from("supplier_products").select(SUPPLIER_PRODUCT_COLUMNS).eq("supplier_id", current.supplier_id).eq("active", true).order("product_name").order("grade"),
    supabase.from("supplier_rates").select(SUPPLIER_RATE_COLUMNS).eq("supplier_id", current.supplier_id).order("created_at", { ascending: false }).limit(2000),
  ]);
  if (products.error) throw new Error(`Could not load your products: ${products.error.message}`);
  if (rates.error) throw new Error(`Could not load your prices: ${rates.error.message}`);
  const productRows = (products.data ?? []) as SupplierProductRow[];
  const byProduct = ratesByProduct((rates.data ?? []) as SupplierRateRow[]);
  const now = new Date();

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Your products and prices</h1>
      <p className="mt-2 max-w-2xl text-slate-700">
        Keep the price we can buy each product at up to date. Each time you save, the new price is added and the old one stays in the history.
      </p>

      {productRows.length === 0 ? (
        <p className="mt-8 rounded-lg border border-slate-200 bg-white p-6 text-slate-700">
          No products are on your list yet. We will add the products you supply us; write to{" "}
          <a href="mailto:info@terratechbharat.com" className="font-semibold text-navy underline underline-offset-4">
            info@terratechbharat.com
          </a>{" "}
          if something is missing.
        </p>
      ) : (
        <ul className="mt-8 space-y-6">
          {productRows.map((product) => {
            const history = byProduct.get(product.id) ?? [];
            const latest = history[0] ?? null;
            const change = latest ? priceChange(latest, history[1]) : null;
            const stale = latest ? daysSince(latest.created_at, now) > STALE_AFTER_DAYS : false;
            const headingId = `product-${product.id}`;
            return (
              <li key={product.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <section aria-labelledby={headingId}>
                  <h2 id={headingId} className="text-lg font-semibold text-navy [overflow-wrap:anywhere]">
                    {supplierProductName(product)}
                  </h2>
                  {product.notes ? <p className="mt-1 text-sm text-slate-600 [overflow-wrap:anywhere]">{product.notes}</p> : null}

                  {latest ? (
                    <div className="mt-3">
                      <p className="text-xl font-bold text-slate-900">
                        {supplierPriceText(latest)}
                        {change !== null && change !== 0 ? (
                          <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 align-middle text-sm font-semibold text-slate-800">
                            {change > 0 ? "▲ " : "▼ "}
                            {changeText(change, latest.currency)}
                          </span>
                        ) : null}
                      </p>
                      {supplierTermsText(latest) ? <p className="text-sm text-slate-700">{supplierTermsText(latest)}</p> : null}
                      <p className={`mt-1 text-sm ${stale ? "font-semibold text-red-700" : "text-slate-600"}`}>
                        Last updated {ageInWords(latest.created_at, now).toLowerCase()} ({formatDateTimeIst(latest.created_at)}) by {enteredByText(latest)}
                        {stale ? ". Please check it is still right." : ""}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 font-semibold text-orange-dark">No price yet. Please add your price.</p>
                  )}

                  <details className="mt-4 group" open={!latest}>
                    <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-md bg-orange px-4 text-sm font-semibold text-on-orange hover:bg-orange-hover">
                      {latest ? "Update price" : "Add price"}
                    </summary>
                    <div className="mt-4">
                      <SupplierRateForm action={saveSupplierRate} supplierProductId={product.id} latest={latest} listHref="/supplier" />
                    </div>
                  </details>

                  {history.length > 0 ? (
                    <details className="mt-4">
                      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-navy underline underline-offset-4">
                        Price history ({history.length})
                      </summary>
                      <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200 text-sm">
                        {history.slice(0, HISTORY_ROWS).map((rate) => (
                          <li key={rate.id} className="py-2">
                            <span className="font-semibold text-slate-900">{supplierPriceText(rate)}</span>
                            {supplierTermsText(rate) ? <span className="text-slate-700"> · {supplierTermsText(rate)}</span> : null}
                            <span className="block text-slate-600">
                              {formatDateTimeIst(rate.created_at)} · {enteredByText(rate)}
                            </span>
                            {rate.notes ? <span className="block text-slate-700 [overflow-wrap:anywhere]">{rate.notes}</span> : null}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </section>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
