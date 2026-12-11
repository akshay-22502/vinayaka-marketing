import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { QuotationFields, type QuotationBuyerOption, type QuotationProductOption } from "@/components/admin/QuotationFields";
import { QuotationStatusBadge } from "@/components/admin/QuotationStatusBadge";
import {
  DEFAULT_VALID_DAYS,
  QUOTATION_COLUMNS,
  QUOTATION_ITEM_COLUMNS,
  addDays,
  itemTitle,
  moneyText,
  quotationSums,
  todayInIndia,
  type QuotationCurrency,
  type QuotationItemRow,
  type QuotationRow,
} from "@/lib/admin/quotations";
import { PORT_COLUMNS, type PortRow } from "@/lib/admin/ports";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { countryName, formatDateTimeIst } from "@/lib/format";
import { deleteQuotation, duplicateQuotation, saveQuotation, sendQuotationToPortal } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New quotation" : "Quotation" };
}

type Supabase = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

type BuyerRow = {
  id: string;
  company: string;
  country: string;
  contact_person: string;
  email: string;
  phone: string;
  mobile: string;
  location: string;
  city: string | null;
  state: string | null;
  billing_address: string;
};

const CURRENCY_BY_COUNTRY: Record<string, QuotationCurrency> = { IN: "INR", AE: "AED" };

/** "Plot 12, GIDC, Vatva, Ahmedabad, Gujarat, India", without repeating a part the location already has. */
function buyerAddress(buyer: BuyerRow): string {
  const parts: string[] = [];
  for (const part of [buyer.location, buyer.city ?? "", buyer.state ?? "", countryName(buyer.country)]) {
    const clean = part.trim();
    if (clean && !parts.some((existing) => existing.toLowerCase().includes(clean.toLowerCase()))) parts.push(clean);
  }
  return parts.join(", ");
}

async function loadOptions(supabase: Supabase): Promise<{ buyers: QuotationBuyerOption[]; products: QuotationProductOption[]; ports: PortRow[] }> {
  const [buyers, products, grades, ports, defaults] = await Promise.all([
    supabase.from("wholesale_buyers").select("id, company, country, contact_person, email, phone, mobile, location, city, state, billing_address").order("company").limit(5000),
    supabase.from("products").select("id, name, sort_order, categories(name, sort_order)").order("name"),
    supabase.from("spec_models").select("id, product_id, code, sort_order").order("sort_order"),
    supabase.from("ports").select(PORT_COLUMNS).order("sort_order").order("country").order("name"),
    // Each buyer's default delivery port (set by the buyer in the portal).
    supabase.from("buyer_delivery_locations").select("buyer_id, port_id").eq("is_default", true).eq("kind", "port").limit(5000),
  ]);
  if (defaults.error) throw new Error(`Could not load delivery locations: ${defaults.error.message}`);
  const defaultPort = new Map(((defaults.data ?? []) as { buyer_id: string; port_id: string | null }[]).map((row) => [row.buyer_id, row.port_id]));
  if (ports.error) throw new Error(`Could not load ports: ${ports.error.message}`);
  if (buyers.error) throw new Error(`Could not load buyers: ${buyers.error.message}`);
  if (products.error) throw new Error(`Could not load products: ${products.error.message}`);
  if (grades.error) throw new Error(`Could not load grades: ${grades.error.message}`);

  const gradesOf = new Map<string, { id: string; code: string }[]>();
  for (const grade of (grades.data ?? []) as { id: string; product_id: string; code: string }[]) {
    const list = gradesOf.get(grade.product_id) ?? [];
    list.push({ id: grade.id, code: grade.code });
    gradesOf.set(grade.product_id, list);
  }

  type ProductRow = { id: string; name: string; sort_order: number; categories: { name: string; sort_order: number } | null };
  const productOptions = ((products.data ?? []) as unknown as ProductRow[])
    .sort((a, b) => (a.categories?.sort_order ?? 0) - (b.categories?.sort_order ?? 0) || a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((product) => ({ id: product.id, name: product.name, category: product.categories?.name ?? "", grades: gradesOf.get(product.id) ?? [] }));

  const buyerOptions = ((buyers.data ?? []) as BuyerRow[]).map((buyer) => ({
    id: buyer.id,
    company: buyer.company,
    contact_person: buyer.contact_person,
    email: buyer.email,
    phone: buyer.phone || buyer.mobile,
    address: buyer.billing_address?.trim() || buyerAddress(buyer),
    place: [buyer.city, countryName(buyer.country)].filter(Boolean).join(", "),
    currency: CURRENCY_BY_COUNTRY[buyer.country] ?? "USD",
    discharge_port_id: defaultPort.get(buyer.id) ?? null,
  }));
  return { buyers: buyerOptions, products: productOptions, ports: (ports.data ?? []) as PortRow[] };
}

export default async function QuotationPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("quotations", "view");
  const { id } = await params;
  const query = await searchParams;
  const today = todayInIndia();
  const validUntil = addDays(today, DEFAULT_VALID_DAYS);

  if (id === "new") {
    const { buyers, products, ports } = await loadOptions(supabase);
    const buyerParam = typeof query.buyer === "string" ? query.buyer : "";
    const initialBuyer = buyers.find((buyer) => buyer.id === buyerParam) ?? null;
    return (
      <>
        <Link href="/admin/quotations" className="text-sm font-semibold text-navy underline underline-offset-4">
          All quotations
        </Link>
        <div className="mt-3">
          <PageHeader title="New quotation" intro="Fill this in, save, then download the PDF. It gets a number like TTB-QT-261207-01." />
        </div>
        <div className="mt-6 max-w-2xl">
          <EntityForm action={saveQuotation} listHref="/admin/quotations" submitLabel="Save and make PDF">
            <QuotationFields quote={null} buyers={buyers} products={products} ports={ports} today={today} validUntil={validUntil} initialBuyer={initialBuyer} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const [found, itemsResult, options, portalResult] = await Promise.all([
    supabase.from("sales_quotations").select(QUOTATION_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("sales_quotation_items").select(QUOTATION_ITEM_COLUMNS).eq("quotation_id", id).order("sort_order"),
    loadOptions(supabase),
    supabase.from("sales_quotations").select("sent_at, buyer_response, buyer_response_at, buyer_response_by, buyer_comment").eq("id", id).maybeSingle(),
  ]);
  if (portalResult.error) throw new Error(`Could not load the quotation's portal state: ${portalResult.error.message}`);
  if (found.error) throw new Error(`Could not load the quotation: ${found.error.message}`);
  if (itemsResult.error) throw new Error(`Could not load the quotation's products: ${itemsResult.error.message}`);
  if (!found.data) notFound();
  const quote = found.data as unknown as QuotationRow;
  const items = (itemsResult.data ?? []) as unknown as QuotationItemRow[];
  const sums = quotationSums(items, quote.tax_percent);
  const productsLine = items.map(itemTitle).join(" · ");
  const justSaved = query.saved === "1";
  const pdfHref = `/admin/quotations/${quote.id}/pdf`;
  const portal = portalResult.data as { sent_at: string | null; buyer_response: string | null; buyer_response_at: string | null; buyer_response_by: string; buyer_comment: string } | null;
  let portalMembers = 0;
  if (quote.buyer_id) {
    const { count } = await supabase.from("portal_members").select("id", { count: "exact", head: true }).eq("buyer_id", quote.buyer_id).neq("status", "removed");
    portalMembers = count ?? 0;
  }
  const inPortal = quote.buyer_id !== null && (quote.status === "sent" || quote.status === "accepted");
  const portalNote = query.portal === "sent" ? `Shown in the buyer's portal. ${Number(query.emailed) || 0} people were emailed a link.` : query.portal === "no-buyer" ? "Link this quotation to a buyer first." : null;

  return (
    <>
      <Link href="/admin/quotations" className="text-sm font-semibold text-navy underline underline-offset-4">
        All quotations
      </Link>
      <div className="mt-3">
        <PageHeader title={quote.company} intro={productsLine ? `${quote.quote_number} · ${productsLine}` : quote.quote_number} />
        <p className="mt-2">
          <QuotationStatusBadge status={quote.status} />
        </p>
      </div>

      <section aria-labelledby="pdf-heading" className="mt-6 max-w-2xl rounded-lg border border-navy/20 bg-slate-50 p-4">
        {query.emailed === "1" ? (
          <p role="status" className="mb-3 text-sm font-semibold text-green-800">
            Email sent with the quotation attached. A copy is in Inbox &gt; Sent.
          </p>
        ) : null}
        {justSaved ? (
          <p role="status" className="mb-3 text-sm font-semibold text-green-800">
            Saved as {quote.quote_number}. Your PDF is ready.
          </p>
        ) : null}
        <h2 id="pdf-heading" className="text-sm font-semibold uppercase tracking-wide text-slate-600">
          Total
        </h2>
        <p className="text-2xl font-bold tabular-nums text-navy">{moneyText(sums.total, quote.currency)}</p>
        {sums.tax === null ? <p className="text-sm text-slate-600">Before tax</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={`${pdfHref}?download=1`} className="btn btn-primary">
            Download PDF
          </a>
          <a href={pdfHref} target="_blank" rel="noopener" className="btn btn-secondary">
            Open PDF
          </a>
          <Link href={`/admin/quotations/${quote.id}/email`} className="btn btn-secondary">
            Send by email
          </Link>
          <Link href={`/admin/inbox?attach=${quote.id}`} className="btn btn-secondary">
            Reply to an email
          </Link>
          <form action={duplicateQuotation.bind(null, quote.id)}>
            <button type="submit" className="btn btn-secondary">
              Copy to a new quotation
            </button>
          </form>
        </div>
        <p className="mt-3 text-sm text-slate-600">Change anything below and save; the PDF always shows the saved quotation.</p>
      </section>

      <section aria-labelledby="portal-heading" className="mt-6 max-w-2xl rounded-lg border border-slate-200 p-4">
        <h2 id="portal-heading" className="font-semibold text-navy">
          Buyer portal
        </h2>
        {portalNote ? (
          <p role="status" className="mt-2 text-sm font-semibold text-green-800">
            {portalNote}
          </p>
        ) : null}
        {portal?.buyer_response ? (
          <div className={`mt-2 rounded-md border px-3 py-2 text-sm ${portal.buyer_response === "accepted" ? "border-green-300 bg-green-50 text-green-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
            <p className="font-semibold [overflow-wrap:anywhere]">
              {portal.buyer_response === "accepted" ? "Accepted" : "Changes asked"} by {portal.buyer_response_by}
              {portal.buyer_response_at ? `, ${formatDateTimeIst(portal.buyer_response_at)}` : ""}
            </p>
            {portal.buyer_comment ? <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{portal.buyer_comment}</p> : null}
          </div>
        ) : null}
        <p className="mt-2 text-sm text-slate-700">
          {!quote.buyer_id
            ? "Not linked to a buyer, so it is not in any portal. Pick the company from your buyers below to link it."
            : inPortal
              ? `The buyer can see this quotation in their portal${portal?.sent_at ? ` (sent ${formatDateTimeIst(portal.sent_at)})` : ""}.`
              : "The buyer cannot see this quotation: only Sent and Accepted quotations show in the portal."}
          {quote.buyer_id && portalMembers === 0 ? " Nobody at this buyer has portal access yet: invite them from the buyer's page." : ""}
        </p>
        {quote.buyer_id && portalMembers > 0 && quote.status !== "accepted" ? (
          <form action={sendQuotationToPortal.bind(null, quote.id)} className="mt-3">
            <button type="submit" className="btn btn-primary">
              {inPortal ? "Send again to the buyer's portal" : "Send to the buyer's portal"}
            </button>
            <p className="mt-1 text-sm text-slate-600">
              Marks it Sent and emails a link to the {portalMembers} {portalMembers === 1 ? "person" : "people"} with portal access. Save your changes first.
            </p>
          </form>
        ) : null}
      </section>

      <div className="mt-8 max-w-2xl">
        <EntityForm action={saveQuotation} id={quote.id} listHref="/admin/quotations">
          <QuotationFields key={quote.updated_at} quote={quote} items={items} buyers={options.buyers} products={options.products} ports={options.ports} today={today} validUntil={validUntil} />
        </EntityForm>
        <DeleteButton id={quote.id} name={quote.quote_number} noun="quotation" action={deleteQuotation} listHref="/admin/quotations" />
      </div>
    </>
  );
}
