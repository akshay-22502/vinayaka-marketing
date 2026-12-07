import type { Metadata } from "next";
import Link from "next/link";
import { QuoteStatusBadge } from "@/components/admin/QuoteBadges";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BuyerNoteForm } from "@/components/admin/BuyerNoteForm";
import { BuyerStatusBadge } from "@/components/admin/BuyerStatusBadge";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { ContactEmails, ContactEmailsLoading } from "@/components/admin/inbox/ContactEmails";
import { Field } from "@/components/admin/Field";
import { NoteDeleteButton } from "@/components/admin/NoteDeleteButton";
import { PageHeader } from "@/components/admin/PageHeader";
import { PERSON_CARD_COLUMNS, PeopleSection, type PersonCard } from "@/components/admin/PeopleSection";
import { PORTAL_MEMBER_COLUMNS, PortalAccessSection, type PortalMemberCard } from "@/components/admin/PortalAccessSection";
import {
  BUYER_COUNTRIES,
  BUYER_PRIORITIES,
  type BuyerCountry,
  BUYER_PRIORITY_LABELS,
  BUYER_STATUSES,
  BUYER_STATUS_LABELS,
  buyerPlace,
  websiteHref,
} from "@/lib/admin/buyers";
import { firstEmail } from "@/lib/admin/campaigns";
import { personName } from "@/lib/admin/people";
import { DELIVERY_LOCATION_COLUMNS, locationLine, type DeliveryLocationRow } from "@/lib/portal/company";
import { safeMailto } from "@/lib/admin/quote-view";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { telHref, whatsappHref } from "@/lib/contact";
import { sentCampaignsFor } from "@/lib/campaigns/buyer-campaigns";
import { countryName, formatDateTimeIst } from "@/lib/format";
import { addBuyerNote, deleteBuyer, deleteBuyerNote, saveBuyer } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type BuyerRow = {
  id: string;
  company: string;
  country: BuyerCountry;
  buyer_type: string;
  interested_in: string;
  location: string;
  city: string;
  state: string;
  contact_person: string;
  phone: string;
  mobile: string;
  email: string;
  website: string;
  priority: string | null;
  status: string;
  source: string;
  email_opt_out: boolean;
  legal_name: string;
  tax_id: string;
  billing_address: string;
  created_at: string;
  updated_at: string;
};

type NoteRow = { id: string; body: string; status: string | null; created_at: string };

const COLUMNS =
  "id, company, country, buyer_type, interested_in, location, city, state, contact_person, phone, mobile, email, website, priority, status, source, email_opt_out, legal_name, tax_id, billing_address, created_at, updated_at";

const COUNTRY_OPTIONS = [
  { value: "", label: "Choose a country" },
  ...BUYER_COUNTRIES.map((value) => ({ value, label: value === "AE" ? "United Arab Emirates (UAE)" : countryName(value) })),
];
const PRIORITY_OPTIONS = [{ value: "", label: "Not set" }, ...BUYER_PRIORITIES.map((value) => ({ value, label: BUYER_PRIORITY_LABELS[value] }))];
const STATUS_OPTIONS = BUYER_STATUSES.map((value) => ({ value, label: BUYER_STATUS_LABELS[value] }));

const contactLink =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-navy hover:bg-slate-50";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New buyer" : "Buyer" };
}

/** The details form, shared by "New buyer" and an existing buyer. */
function BuyerFields({ buyer }: { buyer: BuyerRow | null }) {
  return (
    <div key={buyer?.updated_at ?? "new"} className="space-y-6">
      <Field label="Company" name="company" required maxLength={200} defaultValue={buyer?.company} />
      <Field label="Country" name="country" type="select" required options={COUNTRY_OPTIONS} defaultValue={buyer?.country ?? ""} />
      {buyer ? null : (
        <Field label="Status" name="status" type="select" options={STATUS_OPTIONS} defaultValue="not_contacted" />
      )}
      <Field label="Priority" name="priority" type="select" options={PRIORITY_OPTIONS} defaultValue={buyer?.priority ?? ""} />
      <Field label="Type" name="buyer_type" maxLength={120} defaultValue={buyer?.buyer_type} hint="For example Trader, Distributor or EPC contractor." />
      <Field
        label="What they would buy"
        name="interested_in"
        type="textarea"
        rows={3}
        maxLength={1000}
        defaultValue={buyer?.interested_in}
      />
      <Field label="City" name="city" maxLength={100} defaultValue={buyer?.city} hint="For example Ahmedabad or Dubai. The buyers list filters by it." />
      <Field label="State / emirate" name="state" maxLength={100} defaultValue={buyer?.state} hint="For example Gujarat or Sharjah." />
      <Field label="Area / address" name="location" maxLength={200} defaultValue={buyer?.location} hint="Optional: the area or street address." />
      <Field label="Phone" name="phone" type="tel" inputMode="tel" maxLength={100} defaultValue={buyer?.phone} />
      <Field
        label="Mobile / WhatsApp"
        name="mobile"
        type="tel"
        inputMode="tel"
        maxLength={100}
        defaultValue={buyer?.mobile}
        hint="With the country code, for example +971 50 123 4567."
      />
      <Field label="Email" name="email" type="email" inputMode="email" maxLength={200} defaultValue={buyer?.email} />
      <Field label="Website" name="website" maxLength={300} spellCheck={false} defaultValue={buyer?.website} />
      <Field label="Source" name="source" maxLength={300} defaultValue={buyer?.source} hint="Where the contact details came from." />
      <Field label="Registered name" name="legal_name" maxLength={300} defaultValue={buyer?.legal_name} hint="As on their tax registration. The buyer can also fill this in the portal." />
      <Field label="Tax number" name="tax_id" maxLength={60} defaultValue={buyer?.tax_id} hint="GSTIN in India, TRN in the UAE, or the VAT number." />
      <Field label="Billing address" name="billing_address" type="textarea" rows={3} maxLength={1000} defaultValue={buyer?.billing_address} />
    </div>
  );
}

export default async function BuyerPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin();
  const { id } = await params;

  if (id === "new") {
    return (
      <>
        <Link href="/admin/buyers" className="text-sm font-semibold text-navy underline underline-offset-4">
          All buyers
        </Link>
        <div className="mt-3">
          <PageHeader title="New buyer" intro="After saving you can add the people you deal with there, and notes about the buyer." />
        </div>
        <div className="mt-8 max-w-2xl">
          <EntityForm action={saveBuyer} listHref="/admin/buyers">
            <BuyerFields buyer={null} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const [buyerResult, notesResult, peopleResult, portalResult, locationsResult, requestsResult] = await Promise.all([
    supabase.from("wholesale_buyers").select(COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("wholesale_buyer_notes").select("id, body, status, created_at").eq("buyer_id", id).order("created_at", { ascending: false }),
    supabase.from("people").select(PERSON_CARD_COLUMNS).eq("buyer_id", id).order("is_primary", { ascending: false }).order("created_at"),
    supabase.from("portal_members").select(PORTAL_MEMBER_COLUMNS).eq("buyer_id", id).order("status").order("invited_at"),
    supabase.from("buyer_delivery_locations").select(DELIVERY_LOCATION_COLUMNS).eq("buyer_id", id).order("is_default", { ascending: false }).order("created_at"),
    supabase.from("quote_requests").select("id, status, requested_by, created_at").eq("buyer_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  if (requestsResult.error) throw new Error(`Could not load the buyer's quote requests: ${requestsResult.error.message}`);
  const portalRequests = (requestsResult.data ?? []) as { id: string; status: string; requested_by: string; created_at: string }[];
  if (buyerResult.error) throw new Error(`Could not load the buyer: ${buyerResult.error.message}`);
  if (notesResult.error) throw new Error(`Could not load the buyer's notes: ${notesResult.error.message}`);
  if (peopleResult.error) throw new Error(`Could not load the buyer's people: ${peopleResult.error.message}`);
  if (locationsResult.error) throw new Error(`Could not load the buyer's delivery locations: ${locationsResult.error.message}`);
  if (portalResult.error) throw new Error(`Could not load the buyer's portal access: ${portalResult.error.message}`);
  if (!buyerResult.data) notFound();
  const people = (peopleResult.data ?? []) as PersonCard[];
  const buyer = buyerResult.data as BuyerRow;
  const notes = (notesResult.data ?? []) as NoteRow[];
  const sentCampaigns = (await sentCampaignsFor(supabase, [buyer.id])).get(buyer.id) ?? [];

  const call = telHref(buyer.mobile) ?? telHref(buyer.phone);
  const whatsapp = whatsappHref(buyer.mobile);
  const mailto = safeMailto(buyer.email);
  const website = websiteHref(buyer.website);
  const canSendTemplate = firstEmail(buyer.email) !== null && !buyer.email_opt_out;
  const query = await searchParams;
  const emailed = query.emailed === "1";
  const portalNote = typeof query.portal === "string" ? query.portal : undefined;
  const portalMembers = (portalResult.data ?? []) as PortalMemberCard[];
  const locations = (locationsResult.data ?? []) as DeliveryLocationRow[];
  const portalPeople = people.map((person) => ({ id: person.id, label: person.email ? `${personName(person)} (${person.email})` : `${personName(person)} (no email)` }));
  const place = buyerPlace(buyer, countryName(buyer.country));

  // Everything here is shown as plain text by React (escaped); links are only made from values that passed a strict check.
  return (
    <>
      <Link href="/admin/buyers" className="text-sm font-semibold text-navy underline underline-offset-4">
        All buyers
      </Link>
      <div className="mt-3">
        <PageHeader title={buyer.company} intro={place} action={<BuyerStatusBadge status={buyer.status} />} />
      </div>

      {emailed ? (
        <p role="status" className="mt-4 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          Email sent. It is noted under Updates below.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={`/admin/quotations/new?buyer=${buyer.id}`} className="btn btn-secondary">
          Make a quotation
        </Link>
        {canSendTemplate ? (
          <Link href={`/admin/buyers/${buyer.id}/email`} className="btn btn-primary">
            Send a template email
          </Link>
        ) : null}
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

      <PeopleSection company={{ kind: "buyer", id: buyer.id }} people={people} />

      <PortalAccessSection buyerId={buyer.id} members={portalMembers} people={portalPeople} note={portalNote} />

      <section aria-labelledby="delivery-heading" className="mt-10 max-w-2xl">
        <h2 id="delivery-heading" className="text-lg font-semibold text-navy">
          Delivery locations
        </h2>
        <p className="mt-1 text-sm text-slate-600">The buyer keeps these in the portal. A new quotation uses the default port as the port of discharge.</p>
        {locations.length === 0 ? (
          <p className="mt-3 text-slate-600">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
            {locations.map((location) => (
              <li key={location.id} className="py-3">
                <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
                  {locationLine(location)}
                  {location.is_default ? (
                    <span className="ml-2 inline-block rounded-full bg-navy/10 px-2 py-0.5 align-middle text-xs font-semibold text-navy">Default</span>
                  ) : null}
                </p>
                {[location.address, location.contact_name, location.contact_phone, location.notes].filter(Boolean).length > 0 ? (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700 [overflow-wrap:anywhere]">
                    {[location.address, [location.contact_name, location.contact_phone].filter(Boolean).join(", "), location.notes].filter(Boolean).join("\n")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {portalRequests.length > 0 ? (
        <section aria-labelledby="portal-requests-heading" className="mt-10 max-w-2xl">
          <h2 id="portal-requests-heading" className="text-lg font-semibold text-navy">
            Quote requests from the portal
          </h2>
          <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
            {portalRequests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="[overflow-wrap:anywhere]">
                  <Link href={`/admin/quotes/${request.id}`} className="font-semibold text-navy underline underline-offset-4">
                    {formatDateTimeIst(request.created_at)}
                  </Link>
                  <span className="block text-sm text-slate-600">By {request.requested_by}</span>
                </span>
                <QuoteStatusBadge status={request.status} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="update-heading" className="mt-8 max-w-2xl">
        <h2 id="update-heading" className="text-lg font-semibold text-navy">
          Add an update
        </h2>
        <div className="mt-4">
          {/* A new key after each saved note (or status change) brings the form back empty. */}
          <BuyerNoteForm key={`${notes[0]?.id ?? "none"}-${buyer.status}`} buyerId={buyer.id} status={buyer.status} add={addBuyerNote} />
        </div>
      </section>

      <section aria-labelledby="emails-heading" className="mt-10 max-w-2xl">
        <h2 id="emails-heading" className="text-lg font-semibold text-navy">
          Emails
        </h2>
        <Suspense fallback={<ContactEmailsLoading />}>
          <ContactEmails email={buyer.email} />
        </Suspense>
      </section>

      <section aria-labelledby="campaigns-heading" className="mt-10 max-w-2xl">
        <h2 id="campaigns-heading" className="text-lg font-semibold text-navy">
          Campaign emails
        </h2>
        {sentCampaigns.length === 0 ? (
          <p className="mt-3 text-slate-600">No campaign emails sent yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
            {sentCampaigns.map((sent) => (
              <li key={sent.campaign_id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <Link href={`/admin/campaigns/${sent.campaign_id}`} className="font-semibold text-navy underline underline-offset-4 [overflow-wrap:anywhere]">
                  {sent.name}
                </Link>
                <span className="text-sm text-slate-600">
                  {sent.sent_at ? `Sent ${formatDateTimeIst(sent.sent_at)}` : "Sent"}
                  {sent.tracked
                    ? sent.clicked_at
                      ? ` · Opened, clicked ${formatDateTimeIst(sent.clicked_at)}`
                      : sent.opened_at
                        ? ` · Opened ${formatDateTimeIst(sent.opened_at)}`
                        : " · Not opened yet"
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="notes-heading" className="mt-10 max-w-2xl">
        <h2 id="notes-heading" className="text-lg font-semibold text-navy">
          Notes
        </h2>
        {notes.length === 0 ? (
          <p className="mt-3 text-slate-600">No notes yet.</p>
        ) : (
          <ol className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
            {notes.map((note) => (
              <li key={note.id} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-700">
                    {formatDateTimeIst(note.created_at)}
                    {note.status ? (
                      <span className="ml-2 font-normal">
                        Status set to <BuyerStatusBadge status={note.status} />
                      </span>
                    ) : null}
                  </p>
                  <NoteDeleteButton id={note.id} action={deleteBuyerNote} />
                </div>
                {note.body ? <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-slate-900">{note.body}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="details-heading" className="mt-10 max-w-2xl">
        <h2 id="details-heading" className="text-lg font-semibold text-navy">
          Details
        </h2>
        <div className="mt-4">
          <EntityForm action={saveBuyer} id={buyer.id} listHref="/admin/buyers">
            <BuyerFields buyer={buyer} />
          </EntityForm>
        </div>
        <DeleteButton id={buyer.id} name={buyer.company} noun="buyer" action={deleteBuyer} listHref="/admin/buyers" />
      </section>
    </>
  );
}
