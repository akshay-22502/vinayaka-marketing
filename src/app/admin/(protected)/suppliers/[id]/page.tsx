import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { FormSection, FormSections } from "@/components/admin/FormSection";
import { PageParts } from "@/components/admin/PageParts";
import { EntityForm } from "@/components/admin/EntityForm";
import { ContactEmails, ContactEmailsLoading } from "@/components/admin/inbox/ContactEmails";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { ScamFields, ScamWarning } from "@/components/admin/ScamFlag";
import {
  SUPPLIER_LOGIN_COLUMNS,
  SupplierLoginsSection,
  SupplierProductsSection,
  type SupplierLoginCard,
} from "@/components/admin/SupplierPortalSection";
import { PERSON_CARD_COLUMNS, PeopleSection, type PersonCard } from "@/components/admin/PeopleSection";
import { PurchaseTable } from "@/components/admin/PurchaseTable";
import { QuoteStatusBadge } from "@/components/admin/SupplierQuoteBadges";
import { BUYER_PRIORITIES, BUYER_PRIORITY_LABELS, buyerPlace, companyWhatsapp, websiteHref, type BuyerPriority } from "@/lib/admin/buyers";
import { PURCHASE_LIST_COLUMNS, withSums, type PurchaseListRow } from "@/lib/admin/purchase-list";
import { personName } from "@/lib/admin/people";
import { safeMailto } from "@/lib/admin/quote-view";
import { PRICE_BASIS_LABELS, deliveryText, formatUnitPrice, type QuotePriceBasis } from "@/lib/admin/supplier-quotes";
import { canEdit } from "@/lib/admin/access";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { telHref, whatsappHref } from "@/lib/contact";
import {
  SUPPLIER_PRODUCT_COLUMNS,
  SUPPLIER_RATE_COLUMNS,
  productItems,
  ratesByProduct,
  type SupplierProductRow,
  type SupplierRateRow,
} from "@/lib/supplier-portal/rates";
import { deleteSupplier, saveSupplier } from "../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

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
  "btn-sm";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New supplier" : "Supplier" };
}

/** The details form, shared by "New supplier" and an existing supplier. */
function SupplierFields({ supplier }: { supplier: SupplierRow | null }) {
  return (
    <div key={supplier?.updated_at ?? "new"}>
      <FormSections>
        <FormSection title="Company">
          <Field label="Company" name="name" required maxLength={200} defaultValue={supplier?.name} />
          <Field
            label="Priority"
            name="priority"
            type="select"
            options={PRIORITY_OPTIONS}
            defaultValue={supplier?.priority ?? ""}
            hint="Used to sort and filter Admin > Suppliers."
          />
          <Field
            label="What they make"
            name="makes"
            type="textarea"
            rows={3}
            maxLength={1000}
            defaultValue={supplier?.makes}
            hint="For example HDPE geomembrane, PP biaxial geogrid."
          />
        </FormSection>
        <FormSection title="Contact">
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
        </FormSection>
        <FormSection title="Place">
          <Field label="Country" name="country" maxLength={100} defaultValue={supplier?.country ?? "China"} />
          <Field label="City" name="city" maxLength={100} defaultValue={supplier?.city} hint="For example Tai'an or Ahmedabad. Used by the City filter." />
          <Field label="Area / address" name="location" maxLength={200} defaultValue={supplier?.location} hint="For example High-tech Zone, Shandong." />
        </FormSection>
        <FormSection title="Working with them">
          <Field
            label="Payment terms"
            name="payment_terms"
            maxLength={300}
            defaultValue={supplier?.payment_terms}
            hint="For example 30% advance, 70% against copy of B/L."
          />
          <Field label="Notes" name="notes" type="textarea" rows={4} maxLength={5000} spellCheck defaultValue={supplier?.notes} />
        </FormSection>
        <FormSection title="Scam check" note="Campaign emails skip a company marked as a scam.">
          <ScamFields isScam={supplier?.is_scam ?? false} reason={supplier?.scam_reason ?? ""} />
        </FormSection>
      </FormSections>
    </div>
  );
}

/** The numbers and addresses saved on the supplier, to read or copy. */
function ContactFacts({ supplier }: { supplier: SupplierRow }) {
  const facts = [
    ["Main contact", supplier.contact_person],
    ["Phone", supplier.phone],
    ["Mobile", supplier.mobile],
    ["WhatsApp", supplier.whatsapp],
    ["Email", supplier.email],
    ["Website", supplier.website],
    ["Makes", supplier.makes],
    ["Payment", supplier.payment_terms],
    ["Notes", supplier.notes],
  ].filter(([, value]) => (value ?? "").trim() !== "");
  if (facts.length === 0) return <p className="mt-3 text-sm text-mute">No contact details saved yet. Add them under Edit details.</p>;
  return (
    <dl className="record-facts mt-3">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function SupplierPage({ params, searchParams }: Props) {
  const { supabase, access } = await requireAdmin("suppliers", "view");
  const { id } = await params;
  const query = await searchParams;

  if (id === "new") {
    return (
      <>
        <Link href="/admin/suppliers" className="back-link">
          All suppliers
        </Link>
        <div className="mt-3">
          <PageHeader title="New supplier" intro="After saving you can add purchases from this supplier." />
        </div>
        <div className="mt-8 max-w-5xl">
          <EntityForm action={saveSupplier} listHref="/admin/suppliers">
            <SupplierFields supplier={null} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const [supplierResult, purchasesResult, quotesResult, peopleResult, loginsResult, productsResult, ratesResult, catalogueResult, gradesResult] = await Promise.all([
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
    supabase.from("supplier_portal_members").select(SUPPLIER_LOGIN_COLUMNS).eq("supplier_id", id).order("status").order("invited_at"),
    supabase.from("supplier_products").select(SUPPLIER_PRODUCT_COLUMNS).eq("supplier_id", id).order("product_name").order("grade"),
    supabase.from("supplier_rates").select(SUPPLIER_RATE_COLUMNS).eq("supplier_id", id).order("created_at", { ascending: false }).limit(2000),
    supabase.from("products").select("id, name").order("name"),
    supabase.from("spec_models").select("id, product_id, code").order("sort_order"),
  ]);
  if (supplierResult.error) throw new Error(`Could not load the supplier: ${supplierResult.error.message}`);
  if (purchasesResult.error) throw new Error(`Could not load the supplier's purchases: ${purchasesResult.error.message}`);
  if (quotesResult.error) throw new Error(`Could not load the supplier's quotes: ${quotesResult.error.message}`);
  if (peopleResult.error) throw new Error(`Could not load the supplier's people: ${peopleResult.error.message}`);
  if (loginsResult.error) throw new Error(`Could not load the supplier's logins: ${loginsResult.error.message}`);
  if (productsResult.error) throw new Error(`Could not load the supplier's products: ${productsResult.error.message}`);
  if (ratesResult.error) throw new Error(`Could not load the supplier's prices: ${ratesResult.error.message}`);
  if (!supplierResult.data) notFound();
  const editable = canEdit(access, "suppliers");
  const portalNote = typeof query.portal === "string" ? query.portal : undefined;
  const logins = (loginsResult.data ?? []) as SupplierLoginCard[];
  const supplierProducts = (productsResult.data ?? []) as SupplierProductRow[];
  const rates = ratesByProduct((ratesResult.data ?? []) as SupplierRateRow[]);
  const items = productItems(
    (catalogueResult.data ?? []) as { id: string; name: string }[],
    (gradesResult.data ?? []) as { id: string; product_id: string; code: string }[],
  );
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
      <Link href="/admin/suppliers" className="back-link">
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

      <div className="record">
        <div className="record-main">
          <PageParts
            parts={[
              { id: "people", label: "People" },
              { id: "products", label: "Products and prices" },
              { id: "portal", label: "Logins" },
              { id: "emails", label: "Emails" },
              { id: "quotes", label: "Quotes" },
              { id: "purchases", label: "Purchases" },
              { id: "details", label: "Edit details" },
            ]}
          />
      <PeopleSection company={{ kind: "supplier", id: supplier.id }} people={people} />

      <SupplierProductsSection supplierId={supplier.id} products={supplierProducts} rates={rates} items={items} note={portalNote} editable={editable} />

      <SupplierLoginsSection
        supplierId={supplier.id}
        logins={logins}
        people={people.map((person) => ({
          id: person.id,
          label: `${personName(person)} (${person.email || "no email"})`,
        }))}
        note={portalNote}
        editable={editable}
      />

      <section id="emails" aria-labelledby="emails-heading" className="record-section">
        <h2 id="emails-heading" className="admin-h2">
          Emails
        </h2>
        <Suspense fallback={<ContactEmailsLoading />}>
          <ContactEmails email={supplier.email} />
        </Suspense>
      </section>

      <section id="quotes" aria-labelledby="quotes-heading" className="record-section">
        <h2 id="quotes-heading" className="admin-h2">
          Quotes
        </h2>
        {quotes.length === 0 ? (
          <p className="mt-3 text-mute">
            No quotes from this supplier yet. Add one from a comparison in{" "}
            <Link href="/admin/supplier-quotes" className="font-semibold text-navy underline underline-offset-4">
              Supplier quotes
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-3 row-list">
            {quotes.map((quote) => (
              <li key={quote.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                <span className="min-w-0">
                  <Link
                    href={`/admin/supplier-quotes/${quote.comparison_id}/quotes/${quote.id}`}
                    className="font-semibold text-navy underline underline-offset-4 [overflow-wrap:anywhere]"
                  >
                    {quote.quote_comparisons?.title ?? "Quote"}
                  </Link>
                  <span className="block text-sm text-ink">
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

      <section id="purchases" aria-labelledby="purchases-heading" className="record-section">
        <h2 id="purchases-heading" className="admin-h2">
          Purchases
        </h2>
        {purchases.length === 0 ? (
          <p className="mt-3 text-mute">No purchases from this supplier yet.</p>
        ) : (
          <PurchaseTable rows={purchases} caption={`Purchases from ${supplier.name}, newest first`} />
        )}
      </section>

      <section id="details" aria-labelledby="details-heading" className="record-section">
        <h2 id="details-heading" className="admin-h2">
          Details
        </h2>
        <div className="mt-4">
          <EntityForm action={saveSupplier} id={supplier.id} listHref="/admin/suppliers">
            <SupplierFields supplier={supplier} />
          </EntityForm>
        </div>
        <DeleteButton id={supplier.id} name={supplier.name} noun="supplier" action={deleteSupplier} listHref="/admin/suppliers" />
      </section>
        </div>

        <section aria-labelledby="contact-heading" className="record-side">
          <h2 id="contact-heading" className="admin-h2">
            Contact
          </h2>
          <ContactFacts supplier={supplier} />
        </section>
      </div>
    </>
  );
}
