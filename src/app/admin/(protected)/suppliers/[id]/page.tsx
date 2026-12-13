import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { ContactEmails, ContactEmailsLoading } from "@/components/admin/inbox/ContactEmails";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { ScamFields, ScamWarning } from "@/components/admin/ScamFlag";
import { PERSON_CARD_COLUMNS, PeopleSection, type PersonCard } from "@/components/admin/PeopleSection";
import { PurchaseTable } from "@/components/admin/PurchaseTable";
import { QuoteStatusBadge } from "@/components/admin/SupplierQuoteBadges";
import { BUYER_PRIORITIES, BUYER_PRIORITY_LABELS, buyerPlace, companyWhatsapp, websiteHref, type BuyerPriority } from "@/lib/admin/buyers";
import { PURCHASE_LIST_COLUMNS, withSums, type PurchaseListRow } from "@/lib/admin/purchase-list";
import { safeMailto } from "@/lib/admin/quote-view";
import { PRICE_BASIS_LABELS, deliveryText, formatUnitPrice, type QuotePriceBasis } from "@/lib/admin/supplier-quotes";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { telHref, whatsappHref } from "@/lib/contact";
import { deleteSupplier, saveSupplier } from "../actions";

type Props = { params: Promise<{ id: string }> };

type SupplierRow = {
  id: string;
  name: string;
  priority: BuyerPriority | null;
  country: string;
  location: string;
  city: string;
  contact_person: string;
  phone: string;
  mobile: string;
  whatsapp: string;
  is_scam: boolean;
  scam_reason: string;
  email: string;
  website: string;
  makes: string;
  payment_terms: string;
  notes: string;
  updated_at: string;
};

type SupplierQuoteRow = {
  id: string;
  comparison_id: string;
  status: string;
  currency: string;
  unit_price: number | string;
  price_basis: string;
  incoterm: string | null;
  delivery_place: string;
  quote_date: string | null;
  quote_comparisons: { title: string } | null;
};

const COLUMNS = "id, name, priority, country, city, location, contact_person, phone, mobile, whatsapp, is_scam, scam_reason, email, website, makes, payment_terms, notes, updated_at";

const PRIORITY_OPTIONS = [{ value: "", label: "Not set" }, ...BUYER_PRIORITIES.map((value) => ({ value, label: BUYER_PRIORITY_LABELS[value] }))];

const contactLink =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-navy hover:bg-slate-50";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New supplier" : "Supplier" };
}

/** The details form, shared by "New supplier" and an existing supplier. */
function SupplierFields({ supplier }: { supplier: SupplierRow | null }) {
  return (
    <div key={supplier?.updated_at ?? "new"} className="space-y-6">
      <Field label="Company" name="name" required maxLength={200} defaultValue={supplier?.name} />
      <Field
        label="Priority"
        name="priority"
        type="select"
        options={PRIORITY_OPTIONS}
        defaultValue={supplier?.priority ?? ""}
        hint="Used to sort and filter Admin > Suppliers."
      />
      <Field label="Country" name="country" maxLength={100} defaultValue={supplier?.country ?? "China"} />
      <Field label="City" name="city" maxLength={100} defaultValue={supplier?.city} hint="For example Tai'an or Ahmedabad. Used by the City filter." />
      <Field label="Area / address" name="location" maxLength={200} defaultValue={supplier?.location} hint="For example High-tech Zone, Shandong." />
      <Field
        label="What they make"
        name="makes"
        type="textarea"
        rows={3}
        maxLength={1000}
        defaultValue={supplier?.makes}
        hint="For example HDPE geomembrane, PP biaxial geogrid."
      />
      <Field label="Phone" name="phone" type="tel" inputMode="tel" maxLength={100} defaultValue={supplier?.phone} />
      <Field
        label="Mobile / WeChat"
        name="mobile"
        type="tel"
        inputMode="tel"
        maxLength={100}
        defaultValue={supplier?.mobile}
        hint="With the country code, for example +86 138 0000 0000."
      />
      <Field
        label="WhatsApp"
        name="whatsapp"
        type="tel"
        inputMode="tel"
        maxLength={100}
        defaultValue={supplier?.whatsapp}
        hint="With the country code. Leave blank when it is the mobile number."
      />
      <Field label="Email" name="email" type="email" inputMode="email" maxLength={200} defaultValue={supplier?.email} />
      <Field label="Website" name="website" maxLength={300} spellCheck={false} defaultValue={supplier?.website} />
      <Field
        label="Payment terms"
        name="payment_terms"
        maxLength={300}
        defaultValue={supplier?.payment_terms}
        hint="For example 30% advance, 70% against copy of B/L."
      />
      <Field label="Notes" name="notes" type="textarea" rows={4} maxLength={5000} spellCheck defaultValue={supplier?.notes} />
      <ScamFields isScam={supplier?.is_scam ?? false} reason={supplier?.scam_reason ?? ""} />
    </div>
  );
}

export default async function SupplierPage({ params }: Props) {
  const { supabase } = await requireAdmin("suppliers", "view");
  const { id } = await params;

  if (id === "new") {
    return (
      <>
        <Link href="/admin/suppliers" className="text-sm font-semibold text-navy underline underline-offset-4">
          All suppliers
        </Link>
        <div className="mt-3">
          <PageHeader title="New supplier" intro="After saving you can add purchases from this supplier." />
        </div>
        <div className="mt-8 max-w-2xl">
          <EntityForm action={saveSupplier} listHref="/admin/suppliers">
            <SupplierFields supplier={null} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const [supplierResult, purchasesResult, quotesResult, peopleResult] = await Promise.all([
    supabase.from("suppliers").select(COLUMNS).eq("id", id).maybeSingle(),
    supabase
      .from("purchases")
      .select(PURCHASE_LIST_COLUMNS)
      .eq("supplier_id", id)
      .order("order_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("supplier_quotes")
      .select("id, comparison_id, status, currency, unit_price, price_basis, incoterm, delivery_place, quote_date, quote_comparisons(title)")
      .eq("supplier_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("people").select(PERSON_CARD_COLUMNS).eq("supplier_id", id).order("is_primary", { ascending: false }).order("created_at"),
  ]);
  if (supplierResult.error) throw new Error(`Could not load the supplier: ${supplierResult.error.message}`);
  if (purchasesResult.error) throw new Error(`Could not load the supplier's purchases: ${purchasesResult.error.message}`);
  if (quotesResult.error) throw new Error(`Could not load the supplier's quotes: ${quotesResult.error.message}`);
  if (peopleResult.error) throw new Error(`Could not load the supplier's people: ${peopleResult.error.message}`);
  if (!supplierResult.data) notFound();
  const people = (peopleResult.data ?? []) as PersonCard[];
  const quotes = (quotesResult.data ?? []) as unknown as SupplierQuoteRow[];
  const supplier = supplierResult.data as SupplierRow;
  const purchases = await withSums(supabase, (purchasesResult.data ?? []) as unknown as PurchaseListRow[]);

  const call = telHref(supplier.mobile) ?? telHref(supplier.phone);
  const whatsapp = whatsappHref(companyWhatsapp(supplier));
  const mailto = safeMailto(supplier.email);
  const website = websiteHref(supplier.website);
  const place = buyerPlace({ location: supplier.location, city: supplier.city, state: "" }, supplier.country);

  // Everything here is shown as plain text by React (escaped); links are only made from values that passed a strict check.
  return (
    <>
      <Link href="/admin/suppliers" className="text-sm font-semibold text-navy underline underline-offset-4">
        All suppliers
      </Link>
      <div className="mt-3">
        <PageHeader
          title={supplier.name}
          intro={place}
          action={
            <Link href={`/admin/purchases/new?supplier=${supplier.id}`} className="btn btn-primary">
              New purchase
            </Link>
          }
        />
      </div>

      {supplier.is_scam ? <ScamWarning reason={supplier.scam_reason} noun="supplier" /> : null}

      {call || whatsapp || mailto || website ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {call ? (
            <a href={call} className={contactLink}>
              Call
            </a>
          ) : null}
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={contactLink}>
              WhatsApp
            </a>
          ) : null}
          {mailto ? (
            <a href={mailto} className={contactLink}>
              Email
            </a>
          ) : null}
          {website ? (
            <a href={website} target="_blank" rel="noopener noreferrer" className={contactLink}>
              Website
            </a>
          ) : null}
        </div>
      ) : null}

      <PeopleSection company={{ kind: "supplier", id: supplier.id }} people={people} />

      <section aria-labelledby="emails-heading" className="mt-8 max-w-2xl">
        <h2 id="emails-heading" className="text-lg font-semibold text-navy">
          Emails
        </h2>
        <Suspense fallback={<ContactEmailsLoading />}>
          <ContactEmails email={supplier.email} />
        </Suspense>
      </section>

      <section aria-labelledby="quotes-heading" className="mt-8 max-w-2xl">
        <h2 id="quotes-heading" className="text-lg font-semibold text-navy">
          Quotes
        </h2>
        {quotes.length === 0 ? (
          <p className="mt-3 text-slate-600">
            No quotes from this supplier yet. Add one from a comparison in{" "}
            <Link href="/admin/supplier-quotes" className="font-semibold text-navy underline underline-offset-4">
              Supplier quotes
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {quotes.map((quote) => (
              <li key={quote.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                <span className="min-w-0">
                  <Link
                    href={`/admin/supplier-quotes/${quote.comparison_id}/quotes/${quote.id}`}
                    className="font-semibold text-navy underline underline-offset-4 [overflow-wrap:anywhere]"
                  >
                    {quote.quote_comparisons?.title ?? "Quote"}
                  </Link>
                  <span className="block text-sm text-slate-700">
                    {formatUnitPrice(Number(quote.unit_price), quote.currency)} {PRICE_BASIS_LABELS[quote.price_basis as QuotePriceBasis] ?? ""}
                    {deliveryText(quote) ? ` · ${deliveryText(quote)}` : ""}
                  </span>
                </span>
                <QuoteStatusBadge status={quote.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="purchases-heading" className="mt-8">
        <h2 id="purchases-heading" className="text-lg font-semibold text-navy">
          Purchases
        </h2>
        {purchases.length === 0 ? (
          <p className="mt-3 text-slate-600">No purchases from this supplier yet.</p>
        ) : (
          <PurchaseTable rows={purchases} caption={`Purchases from ${supplier.name}, newest first`} />
        )}
      </section>

      <section aria-labelledby="details-heading" className="mt-10 max-w-2xl">
        <h2 id="details-heading" className="text-lg font-semibold text-navy">
          Details
        </h2>
        <div className="mt-4">
          <EntityForm action={saveSupplier} id={supplier.id} listHref="/admin/suppliers">
            <SupplierFields supplier={supplier} />
          </EntityForm>
        </div>
        <DeleteButton id={supplier.id} name={supplier.name} noun="supplier" action={deleteSupplier} listHref="/admin/suppliers" />
      </section>
    </>
  );
}
