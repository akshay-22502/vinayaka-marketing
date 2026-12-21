import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { formatDateTimeIst } from "@/lib/format";
import {
  SUPPLIER_PRODUCT_COLUMNS,
  SUPPLIER_RATE_COLUMNS,
  STALE_AFTER_DAYS,
  ageInWords,
  daysSince,
  enteredByText,
  supplierPriceText,
  supplierProductName,
  supplierTermsText,
  type SupplierProductRow,
  type SupplierRateRow,
} from "@/lib/supplier-portal/rates";

export const metadata: Metadata = { title: "Supplier rates" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = { product: SupplierProductRow; supplier: string; latest: SupplierRateRow | null };

/**
 * Every supplier's current price for each product, side by side, with when it was last updated.
 * Grouped by product; within a product, cheapest first among prices in the same currency and unit.
 */
export default async function SupplierRatesPage({ searchParams }: Props) {
  const { supabase } = await requireAdmin("suppliers", "view");
  const query = await searchParams;
  const productFilter = typeof query.product === "string" && UUID_PATTERN.test(query.product) ? query.product : "";

  const [products, current, suppliers] = await Promise.all([
    supabase.from("supplier_products").select(SUPPLIER_PRODUCT_COLUMNS).eq("active", true),
    supabase.from("supplier_current_rates").select(SUPPLIER_RATE_COLUMNS),
    supabase.from("suppliers").select("id, name"),
  ]);
  if (products.error) throw new Error(`Could not load supplier products: ${products.error.message}`);
  if (current.error) throw new Error(`Could not load supplier prices: ${current.error.message}`);
  if (suppliers.error) throw new Error(`Could not load suppliers: ${suppliers.error.message}`);

  const names = new Map(((suppliers.data ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]));
  const latestOf = new Map(((current.data ?? []) as SupplierRateRow[]).map((r) => [r.supplier_product_id, r]));

  // Grouped by catalogue product (all grades of it together).
  const groups = new Map<string, { title: string; productId: string | null; rows: Row[] }>();
  for (const product of (products.data ?? []) as SupplierProductRow[]) {
    if (!names.has(product.supplier_id)) continue;
    const key = product.product_id ?? `name:${product.product_name.toLowerCase()}`;
    const group = groups.get(key) ?? { title: product.product_name, productId: product.product_id, rows: [] };
    group.rows.push({ product, supplier: names.get(product.supplier_id) ?? "", latest: latestOf.get(product.id) ?? null });
    groups.set(key, group);
  }
  const allGroups = [...groups.values()].sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true }));
  const shown = productFilter ? allGroups.filter((g) => g.productId === productFilter) : allGroups;
  for (const group of shown) {
    group.rows.sort((a, b) => {
      if (!a.latest || !b.latest) return a.latest ? -1 : b.latest ? 1 : a.supplier.localeCompare(b.supplier);
      const sameBasis = a.latest.currency === b.latest.currency && a.latest.unit === b.latest.unit;
      if (!sameBasis) return `${a.latest.currency}${a.latest.unit}`.localeCompare(`${b.latest.currency}${b.latest.unit}`);
      return Number(a.latest.price) - Number(b.latest.price) || a.product.grade.localeCompare(b.product.grade, "en", { numeric: true });
    });
  }
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Supplier rates"
        intro="What each supplier last told us they can sell at, through the supplier portal or entered by us. Add products and logins on a supplier's page."
      />

      {allGroups.length > 1 ? (
        <nav aria-label="Show one product" className="mt-4 flex flex-wrap gap-2 text-sm">
          <Link
            href="/admin/supplier-rates"
            aria-current={!productFilter ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-3 font-semibold ${!productFilter ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-navy"}`}
          >
            All products
          </Link>
          {allGroups
            .filter((g) => g.productId)
            .map((group) => (
              <Link
                key={group.productId}
                href={`/admin/supplier-rates?product=${group.productId}`}
                aria-current={productFilter === group.productId ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-3 font-semibold ${productFilter === group.productId ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-navy"}`}
              >
                {group.title}
              </Link>
            ))}
        </nav>
      ) : null}

      {shown.length === 0 ? (
        <p className="mt-6 max-w-2xl text-slate-600">
          No supplier products yet. Open a supplier in{" "}
          <Link href="/admin/suppliers" className="font-semibold text-navy underline underline-offset-4">
            Suppliers
          </Link>
          , add the products they offer, and give their people a supplier portal login.
        </p>
      ) : (
        <div className="mt-6 space-y-8">
          {shown.map((group) => (
            <section key={group.productId ?? group.title} aria-label={group.title}>
              <h2 className="text-lg font-semibold text-navy">{group.title}</h2>
              <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {group.rows.map(({ product, supplier, latest }) => {
                  const stale = latest ? daysSince(latest.created_at, now) > STALE_AFTER_DAYS : false;
                  return (
                    <li key={product.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 p-3 text-sm sm:p-4">
                      <div className="min-w-0">
                        <Link
                          href={`/admin/suppliers/${product.supplier_id}#supplier-products-heading`}
                          className="font-semibold text-navy underline underline-offset-4 [overflow-wrap:anywhere]"
                        >
                          {supplier}
                        </Link>
                        <p className="text-slate-700">{product.grade || "All grades"}</p>
                      </div>
                      <div className="min-w-0 sm:text-right">
                        {latest ? (
                          <>
                            <p className="text-base font-semibold text-slate-900">{supplierPriceText(latest)}</p>
                            {supplierTermsText(latest) ? <p className="text-slate-700">{supplierTermsText(latest)}</p> : null}
                            <p className="text-slate-600 [overflow-wrap:anywhere]">
                              <span className={stale ? "font-semibold text-red-700" : "font-semibold text-slate-900"}>{ageInWords(latest.created_at, now)}</span> ·{" "}
                              {formatDateTimeIst(latest.created_at)} · by {enteredByText(latest)}
                            </p>
                            <Link
                              href={`/admin/suppliers/${product.supplier_id}/history?product=${product.id}`}
                              className="inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-4"
                            >
                              History<span className="sr-only"> of {supplierProductName(product)} at {supplier}</span>
                            </Link>
                          </>
                        ) : (
                          <p className="text-slate-600">No price yet</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
