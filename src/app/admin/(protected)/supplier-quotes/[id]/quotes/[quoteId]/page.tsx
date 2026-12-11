import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { QuoteStatusBadge } from "@/components/admin/SupplierQuoteBadges";
import { CONTAINER_TYPES, CONTAINER_TYPE_LABELS, INCOTERMS, INCOTERM_LABELS } from "@/lib/admin/purchases";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import {
  COMPARISON_COLUMNS,
  CURRENCY_NAMES,
  MEETS_STANDARD,
  MEETS_STANDARD_LABELS,
  PRICE_BASES,
  PRICE_BASIS_LABELS,
  QUOTE_COLUMNS,
  QUOTE_CURRENCIES,
  QUOTE_STATUSES,
  QUOTE_STATUS_LABELS,
  TEST_REPORTS,
  TEST_REPORT_LABELS,
  formatUnitPrice,
  purchaseLineFromQuote,
  quoteSums,
  rollsFor,
  suggestedRate,
  todayInIndia,
  type ComparisonRow,
  type QuoteRow,
} from "@/lib/admin/supplier-quotes";
import { deleteSupplierQuote, saveSupplierQuote, startPurchaseFromQuote } from "../../../actions";

type Props = {
  params: Promise<{ id: string; quoteId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Option = { value: string; label: string };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { quoteId } = await params;
  return { title: quoteId === "new" ? "Add a supplier quote" : "Supplier quote" };
}

const text = (value: number | string | null | undefined) => (value === null || value === undefined ? "" : String(value));

function QuoteFields({
  comparison,
  quote,
  suppliers,
  supplierId,
}: {
  comparison: ComparisonRow;
  quote: QuoteRow | null;
  suppliers: Option[];
  supplierId: string;
}) {
  return (
    <div key={quote?.updated_at ?? "new"} className="space-y-6">
      <input type="hidden" name="comparison_id" value={comparison.id} />
      <Field label="Supplier" name="supplier_id" type="select" required options={suppliers} defaultValue={supplierId} />
      <Field label="What they offer" name="product_offered" maxLength={500} defaultValue={quote?.product_offered} hint="As the supplier describes it, for example HDPE smooth 1.5 mm, GRI-GM13." />

      <fieldset className="space-y-6 rounded-lg border border-slate-300 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-800">Price</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Price" name="unit_price" required inputMode="decimal" maxLength={20} defaultValue={text(quote?.unit_price)} />
          <Field
            label="Currency"
            name="currency"
            type="select"
            options={QUOTE_CURRENCIES.map((value) => ({ value, label: CURRENCY_NAMES[value] }))}
            defaultValue={quote?.currency ?? "USD"}
          />
          <Field
            label="Price is"
            name="price_basis"
            type="select"
            options={PRICE_BASES.map((value) => ({ value, label: PRICE_BASIS_LABELS[value] }))}
            defaultValue={quote?.price_basis ?? "sqm"}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Roll width (m)" name="roll_width_m" inputMode="decimal" maxLength={10} defaultValue={text(quote?.roll_width_m)} placeholder="8" />
          <Field label="Roll length (m)" name="roll_length_m" inputMode="decimal" maxLength={10} defaultValue={text(quote?.roll_length_m)} placeholder="140" />
          <Field label="Weight (g/m²)" name="weight_gsm" inputMode="decimal" maxLength={10} defaultValue={text(quote?.weight_gsm)} hint="Needed for a price per kg or tonne. 1.5 mm HDPE is about 1,410." />
        </div>
      </fieldset>

      <fieldset className="space-y-6 rounded-lg border border-slate-300 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-800">Delivery</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Delivery terms"
            name="incoterm"
            type="select"
            options={[{ value: "", label: "Not set" }, ...INCOTERMS.map((value) => ({ value, label: INCOTERM_LABELS[value] }))]}
            defaultValue={quote?.incoterm ?? ""}
          />
          <Field label="Port or place" name="delivery_place" maxLength={200} defaultValue={quote?.delivery_place} hint="For example Mundra, Qingdao or Dar es Salaam." />
          <Field label="Lead time (days)" name="lead_time_days" inputMode="numeric" maxLength={4} defaultValue={text(quote?.lead_time_days)} hint="From order or advance to dispatch." />
          <Field label="Minimum order" name="minimum_order" maxLength={200} defaultValue={quote?.minimum_order} hint="For example 1 × 40 ft." />
          <Field
            label="Container"
            name="container_type"
            type="select"
            options={[{ value: "", label: "Not set" }, ...CONTAINER_TYPES.map((value) => ({ value, label: CONTAINER_TYPE_LABELS[value] }))]}
            defaultValue={quote?.container_type ?? ""}
          />
          <Field label="Rolls per container" name="rolls_per_container" inputMode="numeric" maxLength={6} defaultValue={text(quote?.rolls_per_container)} />
        </div>
        <Field
          label="Our extra cost per container"
          name="extra_cost_per_container"
          inputMode="decimal"
          maxLength={20}
          defaultValue={text(quote?.extra_cost_per_container)}
          hint="Optional, in the same currency as the price. What you would still pay to bring this quote to the same point as the others, for example sea freight on an FOB quote. Added to the price per m²."
        />
        <Field label="What the extra cost is" name="extra_cost_note" maxLength={300} defaultValue={quote?.extra_cost_note} hint="For example sea freight Qingdao to Dar es Salaam, forwarder's rate." />
      </fieldset>

      <Field label="Payment terms" name="payment_terms" maxLength={300} defaultValue={quote?.payment_terms} hint="For example 30% advance, 70% against copy of B/L." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={comparison.standard ? `Meets ${comparison.standard}` : "Meets the standard"}
          name="meets_standard"
          type="select"
          options={MEETS_STANDARD.map((value) => ({ value, label: MEETS_STANDARD_LABELS[value] }))}
          defaultValue={quote?.meets_standard ?? "unknown"}
        />
        <Field
          label="Test report"
          name="test_report"
          type="select"
          options={TEST_REPORTS.map((value) => ({ value, label: TEST_REPORT_LABELS[value] }))}
          defaultValue={quote?.test_report ?? "unknown"}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Quotation number" name="quote_number" maxLength={200} defaultValue={quote?.quote_number} />
        <Field label="Quotation date" name="quote_date" type="date" defaultValue={quote?.quote_date} />
        <Field label="Valid until" name="valid_until" type="date" defaultValue={quote?.valid_until} />
      </div>
      <Field
        label="Status"
        name="status"
        type="select"
        options={QUOTE_STATUSES.map((value) => ({ value, label: QUOTE_STATUS_LABELS[value] }))}
        defaultValue={quote?.status ?? "received"}
        hint="Rejected quotes stay on the page but drop out of the ranking."
      />
      <Field label="Notes" name="notes" type="textarea" rows={4} maxLength={5000} spellCheck defaultValue={quote?.notes} />
    </div>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function SupplierQuotePage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("supplier_quotes", "view");
  const { id, quoteId } = await params;
  if (!UUID_PATTERN.test(id) || (quoteId !== "new" && !UUID_PATTERN.test(quoteId))) notFound();

  const [comparisonResult, suppliersResult, quoteResult] = await Promise.all([
    supabase.from("quote_comparisons").select(COMPARISON_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("suppliers").select("id, name, country").order("name"),
    quoteId === "new"
      ? Promise.resolve({ data: null, error: null })
      : supabase.from("supplier_quotes").select(QUOTE_COLUMNS).eq("id", quoteId).eq("comparison_id", id).maybeSingle(),
  ]);
  if (comparisonResult.error) throw new Error(`Could not load the comparison: ${comparisonResult.error.message}`);
  if (suppliersResult.error) throw new Error(`Could not load suppliers: ${suppliersResult.error.message}`);
  if (quoteResult.error) throw new Error(`Could not load the quote: ${quoteResult.error.message}`);
  if (!comparisonResult.data) notFound();
  const comparison = comparisonResult.data as unknown as ComparisonRow;
  const quote = quoteResult.data as unknown as QuoteRow | null;
  if (quoteId !== "new" && !quote) notFound();

  const suppliers: Option[] = [
    { value: "", label: "Choose a supplier" },
    ...((suppliersResult.data ?? []) as { id: string; name: string; country: string }[]).map((supplier) => ({
      value: supplier.id,
      label: supplier.country ? `${supplier.name} (${supplier.country})` : supplier.name,
    })),
  ];
  const backHref = `/admin/supplier-quotes/${comparison.id}`;
  const back = (
    <Link href={backHref} className="text-sm font-semibold text-navy underline underline-offset-4">
      Back to {comparison.title}
    </Link>
  );

  if (!quote) {
    const wanted = first((await searchParams).supplier);
    const supplierId = wanted && UUID_PATTERN.test(wanted) ? wanted.toLowerCase() : "";
    return (
      <>
        {back}
        <div className="mt-3">
          <PageHeader title="Add a supplier quote" intro={`For ${comparison.title}. Type the prices as the supplier quoted them; the comparison turns them into ${comparison.currency} per m².`} />
        </div>
        <div className="mt-8 max-w-2xl">
          <EntityForm action={saveSupplierQuote} listHref={backHref} submitLabel="Save and compare">
            <QuoteFields comparison={comparison} quote={null} suppliers={suppliers} supplierId={supplierId} />
          </EntityForm>
        </div>
      </>
    );
  }

  const sums = quoteSums(quote, comparison, todayInIndia());
  const line = purchaseLineFromQuote(quote);
  const rateIndia = suggestedRate(quote.currency, "IN", comparison);
  const rateUae = suggestedRate(quote.currency, "AE", comparison);
  const rolls = rollsFor(comparison.quantity_sqm, sums.sqmPerRoll) ?? quote.rolls_per_container ?? null;

  return (
    <>
      {back}
      <div className="mt-3">
        <PageHeader title={quote.suppliers?.name ?? "Supplier quote"} intro={comparison.title} />
        <p className="mt-2 flex flex-wrap items-center gap-3">
          <QuoteStatusBadge status={quote.status} />
          {sums.totalPerSqm !== null ? (
            <span className="text-lg font-bold tabular-nums text-navy">
              {formatUnitPrice(sums.totalPerSqm, comparison.currency)} / m²
            </span>
          ) : null}
          <Link href={`/admin/suppliers/${quote.supplier_id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4">
            Supplier&rsquo;s page
          </Link>
        </p>
      </div>

      <section aria-labelledby="purchase-heading" className="mt-6 max-w-2xl rounded-lg border border-slate-200 bg-slate-50 p-4">
        <h2 id="purchase-heading" className="text-lg font-semibold text-navy">
          Go ahead with this supplier
        </h2>
        {quote.purchase_id ? (
          <p className="mt-2 text-slate-800">
            A purchase was started from this quote.{" "}
            <Link href={`/admin/purchases/${quote.purchase_id}`} className="font-semibold text-navy underline underline-offset-4">
              Open the purchase
            </Link>
          </p>
        ) : line === null ? (
          <p className="mt-2 text-slate-700">Add the roll width and length below to start a purchase from this quote: a purchase is counted in rolls.</p>
        ) : (
          <div className="mt-3">
            <p className="mb-4 text-sm text-slate-700">
              Marks this quote accepted and starts a purchase in Purchases with this supplier, the quotation&rsquo;s terms and one product line at the quoted price. You then follow it through port, delivery and payment there.
            </p>
            <EntityForm action={startPurchaseFromQuote} listHref={backHref} submitLabel="Start the purchase">
              <input type="hidden" name="quote_id" value={quote.id} />
              <div className="space-y-6">
                <Field
                  label="Bought by"
                  name="destination"
                  type="select"
                  options={[
                    { value: "IN", label: "India company (costs in INR)" },
                    { value: "AE", label: "UAE company (costs in AED)" },
                  ]}
                  defaultValue="IN"
                />
                <Field
                  label={`Exchange rate (1 ${quote.currency} in INR or AED)`}
                  name="exchange_rate"
                  required
                  inputMode="decimal"
                  maxLength={20}
                  defaultValue={text(rateIndia)}
                  hint={[
                    "From this comparison's rates:",
                    rateIndia !== null ? `India ${rateIndia}` : "",
                    rateUae !== null ? `UAE ${rateUae}` : "",
                    quote.currency === "INR" ? "(1 for rupees into India)" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
                <Field label="Rolls" name="rolls" required inputMode="numeric" maxLength={9} defaultValue={text(rolls)} hint={`${line.sqm_per_roll} m² per roll.`} />
              </div>
            </EntityForm>
          </div>
        )}
      </section>

      <section aria-labelledby="quote-heading" className="mt-10 max-w-2xl">
        <h2 id="quote-heading" className="text-lg font-semibold text-navy">
          Quote details
        </h2>
        {sums.missing.length > 0 ? (
          <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">To compare this quote fully, add: {sums.missing.join(", ")}.</p>
        ) : null}
        <div className="mt-4">
          <EntityForm action={saveSupplierQuote} id={quote.id} listHref={backHref}>
            <QuoteFields comparison={comparison} quote={quote} suppliers={suppliers} supplierId={quote.supplier_id} />
          </EntityForm>
        </div>
        <DeleteButton id={quote.id} name={`the quote from ${quote.suppliers?.name ?? "this supplier"}`} noun="quote" action={deleteSupplierQuote} listHref={backHref} />
      </section>
    </>
  );
}
