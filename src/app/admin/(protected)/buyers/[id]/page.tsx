import type { Metadata } from "next";
import Link from "next/link";
import { QuoteStatusBadge } from "@/components/admin/QuoteBadges";
import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { BuyerLogEntry } from "@/components/admin/BuyerLogEntry";
import { BuyerLogForm } from "@/components/admin/BuyerLogForm";
import { BuyerNoteEntry } from "@/components/admin/BuyerNoteEntry";
import { BuyerNoteForm } from "@/components/admin/BuyerNoteForm";
import { BuyerStatusBadge } from "@/components/admin/BuyerStatusBadge";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { FormSection, FormSections } from "@/components/admin/FormSection";
import { PageParts } from "@/components/admin/PageParts";
import { EntityForm } from "@/components/admin/EntityForm";
import { CampaignReplyButton } from "@/components/admin/CampaignReplyButton";
import { ContactEmails, ContactEmailsLoading } from "@/components/admin/inbox/ContactEmails";
import { Field } from "@/components/admin/Field";
import { LogStatusBadge } from "@/components/admin/LogStatusBadge";
import { PageHeader } from "@/components/admin/PageHeader";
import { ScamFields, ScamWarning } from "@/components/admin/ScamFlag";
import { PERSON_CARD_COLUMNS, PeopleSection, type PersonCard } from "@/components/admin/PeopleSection";
import { PORTAL_MEMBER_COLUMNS, PortalAccessSection, type PortalMemberCard } from "@/components/admin/PortalAccessSection";
import {
  BUYER_COUNTRIES,
  BUYER_PRIORITIES,
  type BuyerCountry,
  BUYER_PRIORITY_LABELS,
  BUYER_STATUSES,
  BUYER_STATUS_LABELS,
  CONTACT_METHOD_LABELS,
  buyerPlace,
  companyWhatsapp,
  googleMapsHref,
  isContactMethod,
  samePhone,
  websiteHref,
  type BuyerTypeRow,
} from "@/lib/admin/buyers";
import {
  BUYER_LOG_COLUMNS,
  BUYER_TABS,
  BUYER_TAB_LABELS,
  campaignEmailStatus,
  parseBuyerTab,
  type BuyerLogRow,
  type BuyerTab,
} from "@/lib/admin/buyer-logs";
import { firstEmail } from "@/lib/admin/campaigns";
import { personName } from "@/lib/admin/people";
import { DELIVERY_LOCATION_COLUMNS, locationLine, type DeliveryLocationRow } from "@/lib/portal/company";
import { safeMailto } from "@/lib/admin/quote-view";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { telHref, whatsappHref } from "@/lib/contact";
import { countryName, formatDateIst, formatDateTimeIst } from "@/lib/format";
import {
  addBuyerLog,
  addBuyerNote,
  deleteBuyer,
  deleteBuyerLog,
  deleteBuyerNote,
  saveBuyer,
  setCampaignReplied,
  updateBuyerLog,
  updateBuyerNote,
} from "../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type BuyerRow = {
  id: string;
  company: string;
  country: BuyerCountry;
  buyer_type: string;
  buyer_type_id: string | null;
  buyer_types: { name: string } | null;
  interested_in: string;
  location: string;
  city: string;
  state: string;
  contact_person: string;
  phone: string;
  mobile: string;
  whatsapp: string;
  is_scam: boolean;
  scam_reason: string;
  email: string;
  website: string;
  priority: string | null;
  status: string;
  source: string;
  email_opt_out: boolean;
  legal_name: string;
  tax_id: string;
  billing_address: string;
  email_status: string | null;
  email_logged_at: string | null;
  call_status: string | null;
  call_logged_at: string | null;
  call_back_on: string | null;
  campaign_status: string | null;
  google_maps_url: string | null;
  google_hours: string | null;
  google_phone: string | null;
  google_source: string | null;
  google_checked_on: string | null;
  created_at: string;
  updated_at: string;
};

type CampaignEmailRow = {
  id: string;
  campaign_id: string;
  sent_at: string | null;
  tracked: boolean;
  opened_at: string | null;
  clicked_at: string | null;
  replied_at: string | null;
  email_campaigns: { name: string } | null;
};

type NoteRow = { id: string; body: string; status: string | null; method: string | null; created_at: string };

const COLUMNS =
  "id, company, country, buyer_type, buyer_type_id, buyer_types(name), interested_in, location, city, state, contact_person, phone, mobile, whatsapp, is_scam, scam_reason, email, website, priority, status, source, email_opt_out, email_status, email_logged_at, call_status, call_logged_at, call_back_on, campaign_status, legal_name, tax_id, billing_address, google_maps_url, google_hours, google_phone, google_source, google_checked_on, created_at, updated_at";

const COUNTRY_OPTIONS = [
  { value: "", label: "Choose a country" },
  ...BUYER_COUNTRIES.map((value) => ({ value, label: value === "AE" ? "United Arab Emirates (UAE)" : countryName(value) })),
];
const PRIORITY_OPTIONS = [{ value: "", label: "Not set" }, ...BUYER_PRIORITIES.map((value) => ({ value, label: BUYER_PRIORITY_LABELS[value] }))];
const STATUS_OPTIONS = BUYER_STATUSES.map((value) => ({ value, label: BUYER_STATUS_LABELS[value] }));

const contactLink =
  "btn-sm";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New buyer" : "Buyer" };
}

/** The Type choices: "Not set" and each type from Admin > Buyer types. */
function typeOptions(types: readonly BuyerTypeRow[]) {
  return [{ value: "", label: "Not set" }, ...types.map((type) => ({ value: type.id, label: type.name }))];
}

/** A date only ("call back on"), shown in India time. */
function dayText(date: string): string {
  return formatDateIst(`${date}T12:00:00+05:30`);
}

/** "3 entries · last 7 Dec 2026". */
function countLine(count: number, noun: string, last: string | null | undefined): string {
  if (count === 0) return `No ${noun}s yet`;
  return `${count} ${count === 1 ? noun : `${noun}s`}${last ? ` · last ${formatDateIst(last)}` : ""}`;
}

/**
 * One of the four logs as a card at the top of the activity area: its name, its own status and a
 * line under it. The cards are the tabs: the chosen one is outlined and marked as current.
 */
function LogCard({ tab, active, href, status, line }: { tab: BuyerTab; active: boolean; href: string; status: ReactNode; line: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-24 flex-col gap-1.5 border-t-2 p-3 text-left transition-colors ${active ? "border-copper bg-tint" : "border-rule hover:border-navy hover:bg-tint"}`}
    >
      <span className={`text-sm font-semibold ${active ? "text-navy" : "text-mute"}`}>{BUYER_TAB_LABELS[tab]}</span>
      <span className="min-h-6">{status}</span>
      <span className="text-xs text-mute">{line}</span>
    </Link>
  );
}

const nothingYet = <span className="text-sm font-medium text-slate-500">Nothing yet</span>;

/**
 * What the buyer's Google Maps listing says: a link to it, its opening hours and its phone number,
 * set beside the phone saved on the buyer (which stays as it is). Filled in by a lookup, so any
 * part may be missing; with none of them the section says so.
 */
function GoogleListingSection({ buyer }: { buyer: BuyerRow }) {
  const map = googleMapsHref(buyer.google_maps_url);
  const hours = buyer.google_hours?.trim() ?? "";
  const googlePhone = buyer.google_phone?.trim() ?? "";
  const googleCall = telHref(googlePhone);
  const savedPhone = [buyer.phone, buyer.mobile].map((value) => value.trim()).filter(Boolean);
  const matches = savedPhone.some((value) => samePhone(value, googlePhone));
  const empty = !map && hours === "" && googlePhone === "";
  const source = googleSourceLine(buyer);
  return (
    <section aria-labelledby="google-heading" id="google" className="record-section">
      <h2 id="google-heading" className="admin-h2">
        Google listing
      </h2>
      {empty ? (
        <p className="mt-1 text-sm text-mute">No Google Maps listing found for this buyer yet.</p>
      ) : (
        <dl className="record-facts mt-3">
          <div>
            <dt>Map</dt>
          <dd>
            {map ? (
              <a href={map} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy underline underline-offset-4 hover:text-navy/80">
                Open in Google Maps
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              <span className="text-slate-500">Not found</span>
            )}
            </dd>
          </div>
          <div>
            <dt>Hours</dt>
            <dd>{hours !== "" ? hours : <span className="text-slate-500">Not listed</span>}</dd>
          </div>
          <div>
            <dt>Phone</dt>
          <dd>
            <div className="flex flex-col gap-1">
              <span>
                <span className="text-mute">On Google: </span>
                {googlePhone === "" ? (
                  <span className="text-slate-500">Not listed</span>
                ) : googleCall ? (
                  <a href={googleCall} className="font-semibold text-navy underline underline-offset-4">
                    {googlePhone}
                  </a>
                ) : (
                  <span className="[overflow-wrap:anywhere]">{googlePhone}</span>
                )}
              </span>
              <span>
                <span className="text-mute">Saved: </span>
                {savedPhone.length > 0 ? <span className="[overflow-wrap:anywhere]">{savedPhone.join(" · ")}</span> : <span className="text-slate-500">None</span>}
              </span>
            </div>
            {googlePhone !== "" && savedPhone.length > 0 ? (
              <p className={`mt-1 text-xs ${matches ? "text-emerald-800" : "text-amber-800"}`}>
                {matches ? "Same number as the one saved." : "Different from the saved number. The saved one is kept."}
              </p>
            ) : null}
            </dd>
          </div>
        </dl>
      )}
      {source ? <p className="mt-3 text-xs text-mute [overflow-wrap:anywhere]">Source: {source}</p> : null}
    </section>
  );
}

/** "Google Maps place search, matched by phone, website or name · looked up 17 Dec 2026", or null when not recorded. */
function googleSourceLine(buyer: Pick<BuyerRow, "google_source" | "google_checked_on">): string | null {
  const source = buyer.google_source?.trim() ?? "";
  const day = buyer.google_checked_on ? `looked up ${dayText(buyer.google_checked_on)}` : "";
  const line = [source, day].filter(Boolean).join(" · ");
  return line === "" ? null : line;
}

/**
 * Where each part of the buyer's record came from, as far as it is recorded: the contact details
 * (the Source field), the Google listing (its own source and lookup day) and the logs, which date
 * each entry. Nothing is guessed: a part with no record says so.
 */
function DataSourcesSection({ buyer }: { buyer: BuyerRow }) {
  const contactSource = buyer.source.trim();
  const google = googleSourceLine(buyer);
  return (
    <section aria-labelledby="sources-heading" className="record-section">
      <h2 id="sources-heading" className="admin-h2">
        Where this data came from
      </h2>
      <dl className="record-facts mt-3">
        <div>
          <dt>Contact details</dt>
        <dd>
          {contactSource !== "" ? contactSource : <span className="text-slate-500">Not recorded</span>}
          <span className="mt-0.5 block text-xs text-mute">Added to the list {formatDateIst(buyer.created_at)}. Change it under Edit details.</span>
          </dd>
        </div>
        <div>
          <dt>Google listing</dt>
          <dd>{google ?? <span className="text-slate-500">Not looked up yet</span>}</dd>
        </div>
        <div>
          <dt>Notes, calls and emails</dt>
          <dd>Each entry in Activity carries its own date.</dd>
        </div>
        <div>
          <dt>Campaigns</dt>
          <dd>Recorded by the portal when a campaign is sent.</dd>
        </div>
      </dl>
    </section>
  );
}

/** The numbers and addresses saved on the buyer, to read or copy. Calling and writing are the buttons under the name. */
function ContactFacts({ buyer }: { buyer: BuyerRow }) {
  const facts = [
    ["Main contact", buyer.contact_person],
    ["Phone", buyer.phone],
    ["Mobile", buyer.mobile],
    ["WhatsApp", buyer.whatsapp],
    ["Email", buyer.email],
    ["Website", buyer.website],
    ["Priority", BUYER_PRIORITY_LABELS[buyer.priority as keyof typeof BUYER_PRIORITY_LABELS] ?? ""],
    ["Does", buyer.buyer_type],
    ["Would buy", buyer.interested_in],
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

/** The details form, shared by "New buyer" and an existing buyer. */
function BuyerFields({ buyer, types }: { buyer: BuyerRow | null; types: readonly BuyerTypeRow[] }) {
  return (
    <div key={buyer?.updated_at ?? "new"}>
      <FormSections>
        <FormSection title="Company">
          <Field label="Company" name="company" required wide maxLength={200} defaultValue={buyer?.company} />
          <Field
            label="Type"
            name="buyer_type_id"
            type="select"
            options={typeOptions(types)}
            defaultValue={buyer?.buyer_type_id ?? ""}
            hint="Add more types under Buyer types in the menu."
          />
          <Field label="Priority" name="priority" type="select" options={PRIORITY_OPTIONS} defaultValue={buyer?.priority ?? ""} />
          {buyer ? null : (
            <Field label="Status" name="status" type="select" options={STATUS_OPTIONS} defaultValue="not_contacted" />
          )}
          <Field
            label="Description"
            name="buyer_type"
                wide
            maxLength={120}
            defaultValue={buyer?.buyer_type}
            hint="What they do, in a few words. For example Road / civil contractor or Building materials trader."
          />
          <Field
            label="What they would buy"
            name="interested_in"
            type="textarea"
            rows={3}
            maxLength={1000}
            defaultValue={buyer?.interested_in}
          />
        </FormSection>
        <FormSection title="Contact">
          <Field
            label="Phone"
            name="phone"
            type="tel"
            inputMode="tel"
            maxLength={100}
            defaultValue={buyer?.phone}
            hint={buyer?.google_phone?.trim() ? `Google lists ${buyer.google_phone.trim()}.` : undefined}
          />
          <Field
            label="Mobile"
            name="mobile"
            type="tel"
            inputMode="tel"
            maxLength={100}
            defaultValue={buyer?.mobile}
            hint="With the country code, for example +971 50 123 4567."
          />
          <Field
            label="WhatsApp"
            name="whatsapp"
            type="tel"
            inputMode="tel"
            maxLength={100}
            defaultValue={buyer?.whatsapp}
            hint="With the country code. Leave blank when it is the mobile number."
          />
          <Field label="Email" name="email" type="email" inputMode="email" maxLength={200} defaultValue={buyer?.email} />
          <Field label="Website" name="website" maxLength={300} spellCheck={false} defaultValue={buyer?.website} />
          <Field label="Source" name="source" maxLength={300} defaultValue={buyer?.source} hint="Where the contact details came from." />
        </FormSection>
        <FormSection title="Place">
          <Field label="Country" name="country" type="select" required options={COUNTRY_OPTIONS} defaultValue={buyer?.country ?? ""} />
          <Field label="City" name="city" maxLength={100} defaultValue={buyer?.city} hint="For example Ahmedabad or Dubai. The buyers list filters by it." />
          <Field label="State / emirate" name="state" maxLength={100} defaultValue={buyer?.state} hint="For example Gujarat or Sharjah." />
          <Field label="Area / address" name="location" maxLength={200} defaultValue={buyer?.location} hint="Optional: the area or street address." />
        </FormSection>
        <FormSection title="For quotations and invoices" note="The buyer can also fill these in the portal.">
          <Field label="Registered name" name="legal_name" maxLength={300} defaultValue={buyer?.legal_name} hint="As on their tax registration." />
          <Field label="Tax number" name="tax_id" maxLength={60} defaultValue={buyer?.tax_id} hint="GSTIN in India, TRN in the UAE, or the VAT number." />
          <Field label="Billing address" name="billing_address" type="textarea" rows={3} maxLength={1000} defaultValue={buyer?.billing_address} />
        </FormSection>
        <FormSection title="Scam check" note="Campaign emails skip a company marked as a scam.">
          <ScamFields isScam={buyer?.is_scam ?? false} reason={buyer?.scam_reason ?? ""} />
        </FormSection>
      </FormSections>
    </div>
  );
}

export default async function BuyerPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("buyers", "view");
  const { id } = await params;
  const typesResult = await supabase.from("buyer_types").select("id, name, sort_order").order("sort_order").order("name");
  if (typesResult.error) throw new Error(`Could not load the buyer types: ${typesResult.error.message}`);
  const types = (typesResult.data ?? []) as BuyerTypeRow[];

  if (id === "new") {
    return (
      <>
        <Link href="/admin/buyers" className="back-link">
          All buyers
        </Link>
        <div className="mt-3">
          <PageHeader title="New buyer" intro="After saving you can add the people you deal with there, and notes about the buyer." />
        </div>
        <div className="mt-8 max-w-5xl">
          <EntityForm action={saveBuyer} listHref="/admin/buyers">
            <BuyerFields buyer={null} types={types} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const [buyerResult, notesResult, logsResult, campaignResult, peopleResult, portalResult, locationsResult, requestsResult] = await Promise.all([
    supabase.from("wholesale_buyers").select(COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("wholesale_buyer_notes").select("id, body, status, method, created_at").eq("buyer_id", id).order("created_at", { ascending: false }),
    supabase.from("wholesale_buyer_logs").select(BUYER_LOG_COLUMNS).eq("buyer_id", id).order("happened_at", { ascending: false }).order("created_at", { ascending: false }),
    supabase
      .from("email_campaign_recipients")
      .select("id, campaign_id, sent_at, tracked, opened_at, clicked_at, replied_at, email_campaigns(name)")
      .eq("buyer_id", id)
      .eq("status", "sent")
      .order("sent_at", { ascending: false }),
    supabase.from("people").select(PERSON_CARD_COLUMNS).eq("buyer_id", id).order("is_primary", { ascending: false }).order("created_at"),
    supabase.from("portal_members").select(PORTAL_MEMBER_COLUMNS).eq("buyer_id", id).order("status").order("invited_at"),
    supabase.from("buyer_delivery_locations").select(DELIVERY_LOCATION_COLUMNS).eq("buyer_id", id).order("is_default", { ascending: false }).order("created_at"),
    supabase.from("quote_requests").select("id, status, requested_by, created_at").eq("buyer_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  if (requestsResult.error) throw new Error(`Could not load the buyer's quote requests: ${requestsResult.error.message}`);
  const portalRequests = (requestsResult.data ?? []) as { id: string; status: string; requested_by: string; created_at: string }[];
  if (buyerResult.error) throw new Error(`Could not load the buyer: ${buyerResult.error.message}`);
  if (notesResult.error) throw new Error(`Could not load the buyer's notes: ${notesResult.error.message}`);
  if (logsResult.error) throw new Error(`Could not load the buyer's email and call logs: ${logsResult.error.message}`);
  if (campaignResult.error) throw new Error(`Could not load the buyer's campaign emails: ${campaignResult.error.message}`);
  if (peopleResult.error) throw new Error(`Could not load the buyer's people: ${peopleResult.error.message}`);
  if (locationsResult.error) throw new Error(`Could not load the buyer's delivery locations: ${locationsResult.error.message}`);
  if (portalResult.error) throw new Error(`Could not load the buyer's portal access: ${portalResult.error.message}`);
  if (!buyerResult.data) notFound();
  const people = (peopleResult.data ?? []) as PersonCard[];
  const buyer = buyerResult.data as unknown as BuyerRow;
  const notes = (notesResult.data ?? []) as NoteRow[];
  const logs = (logsResult.data ?? []) as BuyerLogRow[];
  const emailLog = logs.filter((entry) => entry.kind === "email");
  const callLog = logs.filter((entry) => entry.kind === "call");
  const campaignEmails = (campaignResult.data ?? []) as unknown as CampaignEmailRow[];
  // WhatsApp campaign messages, for the Campaign log. A failed lookup only leaves them out.
  const whatsappResult = await supabase
    .from("whatsapp_campaign_recipients")
    .select("id, campaign_id, sent_at, whatsapp_campaigns(name)")
    .eq("buyer_id", id)
    .order("sent_at", { ascending: false });
  if (whatsappResult.error) console.error("Could not load the buyer's WhatsApp campaign messages", whatsappResult.error);
  const whatsappMessages = (whatsappResult.data ?? []) as unknown as { id: string; campaign_id: string; sent_at: string; whatsapp_campaigns: { name: string } | null }[];

  const call = telHref(buyer.mobile) ?? telHref(buyer.phone);
  const whatsapp = whatsappHref(companyWhatsapp(buyer));
  const mailto = safeMailto(buyer.email);
  const website = websiteHref(buyer.website);
  const mapHref = googleMapsHref(buyer.google_maps_url);
  const canSendTemplate = firstEmail(buyer.email) !== null && !buyer.email_opt_out;
  const query = await searchParams;
  const emailed = query.emailed === "1";
  const portalNote = typeof query.portal === "string" ? query.portal : undefined;
  const portalMembers = (portalResult.data ?? []) as PortalMemberCard[];
  const locations = (locationsResult.data ?? []) as DeliveryLocationRow[];
  const portalPeople = people.map((person) => ({ id: person.id, label: person.email ? `${personName(person)} (${person.email})` : `${personName(person)} (no email)` }));
  const tab: BuyerTab = emailed && query.tab === undefined ? "emails" : parseBuyerTab(query.tab, query.log);
  const logChannel = query.log === "whatsapp" ? "whatsapp" : "phone";
  const tabHref = (next: BuyerTab) => `/admin/buyers/${buyer.id}${next === "company" ? "" : `?tab=${next}`}#activity`;
  const place = buyerPlace(buyer, countryName(buyer.country));

  // Everything here is shown as plain text by React (escaped); links are only made from values that passed a strict check.
  return (
    <>
      <Link href="/admin/buyers" className="back-link">
        All buyers
      </Link>
      <div className="mt-3">
        <PageHeader title={buyer.company} intro={[buyer.buyer_types?.name, place].filter(Boolean).join(" · ")} action={<BuyerStatusBadge status={buyer.status} />} />
      </div>

      {buyer.is_scam ? <ScamWarning reason={buyer.scam_reason} noun="buyer" /> : null}

      {emailed ? (
        <p role="status" className="mt-4 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          Email sent. It is in the Email log below.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {canSendTemplate ? (
          <Link href={`/admin/buyers/${buyer.id}/email`} className="btn btn-primary">
            Send an email
          </Link>
        ) : null}
        <Link href={`/admin/quotations/new?buyer=${buyer.id}`} className="btn-sm">
          Make a quotation
        </Link>
        {call ? (
          <a href={call} className={contactLink}>
            Call
          </a>
        ) : null}
        <Link href={`/admin/buyers/${buyer.id}?tab=calls#activity`} scroll={false} className={contactLink}>
          Log a call
        </Link>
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
        {mapHref ? (
          <a href={mapHref} target="_blank" rel="noopener noreferrer" className={contactLink}>
            Map
          </a>
        ) : null}
      </div>

      <div className="record">
        <div className="record-main">
          <PageParts
            parts={[
              { id: "activity", label: "Activity" },
              { id: "people", label: "People" },
              { id: "portal", label: "Portal" },
              { id: "delivery", label: "Delivery" },
              ...(portalRequests.length > 0 ? [{ id: "requests", label: "Requests" }] : []),
              { id: "details", label: "Edit details" },
              { id: "google", label: "Google and sources" },
            ]}
          />
      <section id="activity" aria-labelledby="activity-heading" className="record-section">
        <h2 id="activity-heading" className="admin-h2">
          Activity
        </h2>
        <p className="mt-1 text-sm text-mute">Four separate logs, each with its own status. Tap one to open it.</p>
        <nav aria-label="Buyer logs" className="mt-3 grid grid-cols-2 sm:grid-cols-4">
          {BUYER_TABS.map((key) => {
            const card =
              key === "company"
                ? { status: <BuyerStatusBadge status={buyer.status} />, line: countLine(notes.length, "note", notes[0]?.created_at) }
                : key === "emails"
                  ? { status: buyer.email_status ? <LogStatusBadge kind="email" status={buyer.email_status} /> : nothingYet, line: countLine(emailLog.length, "email", buyer.email_logged_at) }
                  : key === "calls"
                    ? {
                        status: buyer.call_status ? <LogStatusBadge kind="call" status={buyer.call_status} /> : nothingYet,
                        line: buyer.call_back_on ? `Call back ${dayText(buyer.call_back_on)}` : countLine(callLog.length, "call", buyer.call_logged_at),
                      }
                    : {
                        status: buyer.campaign_status ? <LogStatusBadge kind="campaign" status={buyer.campaign_status} /> : nothingYet,
                        line: countLine(campaignEmails.length, "campaign", campaignEmails[0]?.sent_at),
                      };
            return <LogCard key={key} tab={key} active={tab === key} href={tabHref(key)} status={card.status} line={card.line} />;
          })}
        </nav>

        <section aria-labelledby="log-heading" className="bg-tint p-4 sm:p-6">
          {tab === "company" ? (
            <>
              <h3 id="log-heading" className="text-base font-semibold text-navy">
                Company log
              </h3>
              <p className="mt-1 text-sm text-mute">Notes about the buyer, and where they are with us. Only you change the company status; calls, emails and campaigns never do.</p>
              <div className="mt-4">
                {/* A new key after each saved note (or status change) brings the form back empty. */}
                <BuyerNoteForm key={`${notes[0]?.id ?? "none"}-${buyer.status}`} buyerId={buyer.id} status={buyer.status} add={addBuyerNote} />
              </div>
              {notes.length === 0 ? (
                <p className="mt-6 text-mute">No notes yet.</p>
              ) : (
                <ol className="mt-6 divide-y divide-rule border-t border-rule">
                  {notes.map((note) => (
                    <li key={`${note.id}-${note.status}-${note.method}-${note.body}`} className="py-4">
                      <BuyerNoteEntry
                        note={note}
                        buyerStatus={buyer.status}
                        update={updateBuyerNote}
                        remove={deleteBuyerNote}
                        heading={
                          <p className="text-sm font-semibold text-ink">
                            {formatDateTimeIst(note.created_at)}
                            {isContactMethod(note.method) ? (
                              <span className="ml-2 badge bg-sky-100 text-sky-900">
                                {CONTACT_METHOD_LABELS[note.method]}
                              </span>
                            ) : null}
                            {note.status ? (
                              <span className="ml-2 font-normal">
                                Status set to <BuyerStatusBadge status={note.status} />
                              </span>
                            ) : null}
                          </p>
                        }
                      />
                    </li>
                  ))}
                </ol>
              )}
            </>
          ) : null}

          {tab === "emails" || tab === "calls" ? (
            <>
              <h3 id="log-heading" className="text-base font-semibold text-navy">
                {tab === "emails" ? "Email log" : "Call log"}
              </h3>
              <p className="mt-1 text-sm text-mute">
                {tab === "emails"
                  ? "Emails you send or get by hand. Emails sent from this page are added as Sent; campaign emails are in Campaigns."
                  : "Phone calls and WhatsApp. The newest entry's status shows on the buyers list."}
              </p>
              <div className="mt-4">
                <BuyerLogForm
                  key={`${tab}-${(tab === "emails" ? emailLog : callLog)[0]?.id ?? "none"}`}
                  kind={tab === "emails" ? "email" : "call"}
                  buyerId={buyer.id}
                  channel={logChannel}
                  save={addBuyerLog}
                />
              </div>
              {(tab === "emails" ? emailLog : callLog).length === 0 ? (
                <p className="mt-6 text-mute">{tab === "emails" ? "No emails logged yet." : "No calls logged yet."}</p>
              ) : (
                <ol className="mt-6 space-y-5 border-t border-rule pt-5">
                  {(tab === "emails" ? emailLog : callLog).map((entry) => (
                    <li key={`${entry.id}-${entry.status}-${entry.happened_at}-${entry.body}-${entry.follow_up_on}-${entry.channel}`}>
                      <BuyerLogEntry entry={entry} buyerId={buyer.id} update={updateBuyerLog} remove={deleteBuyerLog} />
                    </li>
                  ))}
                </ol>
              )}
              {tab === "emails" ? (
                <div className="mt-8 border-t border-rule pt-5">
                  <h4 className="text-sm font-semibold text-ink">In the info@ mailbox</h4>
                  <Suspense fallback={<ContactEmailsLoading />}>
                    <ContactEmails email={buyer.email} />
                  </Suspense>
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "campaigns" ? (
            <>
              <h3 id="log-heading" className="text-base font-semibold text-navy">
                Campaign log
              </h3>
              <p className="mt-1 text-sm text-mute">
                Filled in by itself from the campaigns you send. Mark &quot;They replied&quot; and follow-up campaigns leave this buyer out.
                {buyer.email_opt_out ? " This buyer unsubscribed, so no more campaigns go to them." : ""}
              </p>
              {campaignEmails.length === 0 ? (
                <p className="mt-6 text-mute">No campaign emails sent yet.</p>
              ) : (
                <ol className="mt-5 divide-y divide-rule border-y border-rule">
                  {campaignEmails.map((sent) => (
                    <li key={sent.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <LogStatusBadge kind="campaign" status={campaignEmailStatus(sent)} />
                          <Link href={`/admin/campaigns/${sent.campaign_id}`} className="font-semibold text-navy underline underline-offset-4 [overflow-wrap:anywhere]">
                            {sent.email_campaigns?.name ?? "Deleted campaign"}
                          </Link>
                        </p>
                        <p className="mt-1 text-xs text-mute">
                          {sent.sent_at ? `Sent ${formatDateTimeIst(sent.sent_at)}` : "Sent"}
                          {sent.opened_at ? ` · opened ${formatDateIst(sent.opened_at)}` : ""}
                          {sent.clicked_at ? ` · clicked ${formatDateIst(sent.clicked_at)}` : ""}
                          {sent.replied_at ? ` · replied ${formatDateIst(sent.replied_at)}` : ""}
                          {!sent.tracked && !sent.replied_at ? " · opens not tracked" : ""}
                        </p>
                      </div>
                      <CampaignReplyButton recipientId={sent.id} replied={sent.replied_at !== null} action={setCampaignReplied} />
                    </li>
                  ))}
                </ol>
              )}
              {whatsappMessages.length > 0 ? (
                <>
                  <h4 className="mt-6 text-sm font-semibold text-ink">WhatsApp campaigns</h4>
                  <ol className="mt-2 divide-y divide-rule border-y border-rule">
                    {whatsappMessages.map((sent) => (
                      <li key={sent.id} className="py-3">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="badge bg-green-100  text-green-900">WhatsApp</span>
                          <Link href={`/admin/whatsapp/${sent.campaign_id}`} className="font-semibold text-navy underline underline-offset-4 [overflow-wrap:anywhere]">
                            {sent.whatsapp_campaigns?.name ?? "Deleted campaign"}
                          </Link>
                        </p>
                        <p className="mt-1 text-xs text-mute">Messaged {formatDateTimeIst(sent.sent_at)}</p>
                      </li>
                    ))}
                  </ol>
                </>
              ) : null}
            </>
          ) : null}
        </section>
      </section>

      <PeopleSection company={{ kind: "buyer", id: buyer.id }} people={people} />

      <PortalAccessSection buyerId={buyer.id} members={portalMembers} people={portalPeople} note={portalNote} />

      <section id="delivery" aria-labelledby="delivery-heading" className="record-section">
        <h2 id="delivery-heading" className="admin-h2">
          Delivery locations
        </h2>
        <p className="mt-1 text-sm text-mute">The buyer keeps these in the portal. A new quotation uses the default port as the port of discharge.</p>
        {locations.length === 0 ? (
          <p className="mt-3 text-mute">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-rule border-y border-rule">
            {locations.map((location) => (
              <li key={location.id} className="py-3">
                <p className="font-semibold text-ink [overflow-wrap:anywhere]">
                  {locationLine(location)}
                  {location.is_default ? (
                    <span className="ml-2 badge bg-navy/10 align-middle  text-navy">Default</span>
                  ) : null}
                </p>
                {[location.address, location.contact_name, location.contact_phone, location.notes].filter(Boolean).length > 0 ? (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-ink [overflow-wrap:anywhere]">
                    {[location.address, [location.contact_name, location.contact_phone].filter(Boolean).join(", "), location.notes].filter(Boolean).join("\n")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {portalRequests.length > 0 ? (
        <section id="requests" aria-labelledby="portal-requests-heading" className="record-section">
          <h2 id="portal-requests-heading" className="admin-h2">
            Quote requests from the portal
          </h2>
          <ul className="mt-3 divide-y divide-rule border-y border-rule">
            {portalRequests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="[overflow-wrap:anywhere]">
                  <Link href={`/admin/quotes/${request.id}`} className="font-semibold text-navy underline underline-offset-4">
                    {formatDateTimeIst(request.created_at)}
                  </Link>
                  <span className="block text-sm text-mute">By {request.requested_by}</span>
                </span>
                <QuoteStatusBadge status={request.status} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section id="details" aria-labelledby="details-heading" className="record-section">
        <h2 id="details-heading" className="admin-h2">
          Details
        </h2>
        <div className="mt-4">
          <EntityForm action={saveBuyer} id={buyer.id} listHref="/admin/buyers">
            <BuyerFields buyer={buyer} types={types} />
          </EntityForm>
        </div>
        <DeleteButton id={buyer.id} name={buyer.company} noun="buyer" action={deleteBuyer} listHref="/admin/buyers" />
      </section>
        </div>

        <div className="record-side">
          <section aria-labelledby="contact-heading">
            <h2 id="contact-heading" className="admin-h2">
              Contact
            </h2>
            <ContactFacts buyer={buyer} />
          </section>
          <GoogleListingSection buyer={buyer} />
          <DataSourcesSection buyer={buyer} />
        </div>
      </div>
    </>
  );
}
