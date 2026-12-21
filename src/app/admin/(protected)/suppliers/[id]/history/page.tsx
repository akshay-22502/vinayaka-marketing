import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/PageHeader";
import { changeText } from "@/lib/admin/prices";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { formatDateTimeIst } from "@/lib/format";
import {
  SUPPLIER_EVENT_COLUMNS,
  SUPPLIER_EVENT_LABELS,
  SUPPLIER_PRODUCT_COLUMNS,
  SUPPLIER_RATE_COLUMNS,
  enteredByText,
  historyTimeline,
  priceChange,
  supplierPriceText,
  supplierProductName,
  supplierTermsText,
  type SupplierEventRow,
  type SupplierProductRow,
  type SupplierRateRow,
} from "@/lib/supplier-portal/rates";

export const metadata: Metadata = { title: "Supplier history" };

/** Entries kept on the page. */
const LIMIT = 3000;

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Everything that happened in the supplier portal for one supplier, newest first: every price (with
 * who entered it and the change from the one before), logins given and removed, sign-ins, products
 * added and removed. Nothing here can be changed or deleted.
 */
export default async function SupplierHistoryPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("suppliers", "view");
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const query = await searchParams;
  const productFilter = typeof query.product === "string" && UUID_PATTERN.test(query.product) ? query.product : "";

  const [supplier, products, rates, events] = await Promise.all([
    supabase.from("suppliers").select("id, name").eq("id", id).maybeSingle(),
    supabase.from("supplier_products").select(SUPPLIER_PRODUCT_COLUMNS).eq("supplier_id", id).order("product_name").order("grade"),
    supabase.from("supplier_rates").select(SUPPLIER_RATE_COLUMNS).eq("supplier_id", id).order("created_at", { ascending: false }).limit(LIMIT),
    supabase.from("supplier_portal_events").select(SUPPLIER_EVENT_COLUMNS).eq("supplier_id", id).order("created_at", { ascending: false }).limit(LIMIT),
  ]);
  if (supplier.error) throw new Error(`Could not load the supplier: ${supplier.error.message}`);
  if (!supplier.data) notFound();
  if (products.error) throw new Error(`Could not load products: ${products.error.message}`);
  if (rates.error) throw new Error(`Could not load prices: ${rates.error.message}`);
  if (events.error) throw new Error(`Could not load the history: ${events.error.message}`);

  const productRows = (products.data ?? []) as SupplierProductRow[];
  const productById = new Map(productRows.map((p) => [p.id, p]));
  const rateRows = ((rates.data ?? []) as SupplierRateRow[]).filter((r) => !productFilter || r.supplier_product_id === productFilter);
  const eventRows = ((events.data ?? []) as SupplierEventRow[]).filter((e) => !productFilter || e.supplier_product_id === productFilter);
  const timeline = historyTimeline(rateRows, eventRows);
  const name = (supplier.data as { name: string }).name;
  const base = `/admin/suppliers/${id}/history`;

  return (
    <>
      <Link href={`/admin/suppliers/${id}`} className="text-sm font-semibold text-navy underline underline-offset-4">
        {name}
      </Link>
      <div className="mt-3">
        <PageHeader title="Supplier portal history" intro={`Every price and change for ${name}, newest first.`} />
      </div>

      {productRows.length > 0 ? (
        <nav aria-label="Show one product" className="mt-4 flex flex-wrap gap-2 text-sm">
          <Link
            href={base}
            aria-current={!productFilter ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-3 font-semibold ${!productFilter ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-navy"}`}
          >
            Everything
          </Link>
          {productRows.map((product) => (
            <Link
              key={product.id}
              href={`${base}?product=${product.id}`}
              aria-current={productFilter === product.id ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-3 font-semibold ${productFilter === product.id ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-navy"}`}
            >
              {supplierProductName(product)}
              {product.active ? "" : " (off the list)"}
            </Link>
          ))}
        </nav>
      ) : null}

      {timeline.length === 0 ? (
        <p className="mt-6 text-slate-600">Nothing has happened yet.</p>
      ) : (
        <ol className="mt-6 max-w-3xl divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {timeline.map((entry) => {
            if (entry.kind === "rate") {
              const { rate, previous } = entry;
              const product = productById.get(rate.supplier_product_id);
              const change = priceChange(rate, previous);
              return (
                <li key={`rate-${rate.id}`} className="p-3 text-sm">
                  <p className="text-slate-600">{formatDateTimeIst(rate.created_at)}</p>
                  <p className="mt-0.5">
                    <span className="font-semibold text-slate-900">Price · {product ? supplierProductName(product) : "Product"}:</span>{" "}
                    <span className="font-semibold text-slate-900">{supplierPriceText(rate)}</span>
                    {supplierTermsText(rate) ? <span className="text-slate-700"> · {supplierTermsText(rate)}</span> : null}
                  </p>
                  <p className="text-slate-700">
                    {previous
                      ? change === null
                        ? `Was ${supplierPriceText(previous)}`
                        : change === 0
                          ? "Same price as before"
                          : `${change > 0 ? "▲" : "▼"} ${changeText(change, rate.currency)} (was ${supplierPriceText(previous)})`
                      : "First price"}
                    {" · by "}
                    {enteredByText(rate)}
                  </p>
                  {rate.notes ? <p className="text-slate-700 [overflow-wrap:anywhere]">{rate.notes}</p> : null}
                </li>
              );
            }
            const { event } = entry;
            return (
              <li key={`event-${event.id}`} className="p-3 text-sm">
                <p className="text-slate-600">{formatDateTimeIst(event.created_at)}</p>
                <p className="mt-0.5">
                  <span className="font-semibold text-slate-900">{SUPPLIER_EVENT_LABELS[event.action] ?? event.action}:</span>{" "}
                  <span className="text-slate-800 [overflow-wrap:anywhere]">{event.detail}</span>
                </p>
                <p className="text-slate-600 [overflow-wrap:anywhere]">
                  by {event.actor_name || (event.actor_kind === "admin" ? "Admin" : "Supplier")}
                  {event.actor_kind === "admin" ? " (TerraTechBharat)" : ""}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
