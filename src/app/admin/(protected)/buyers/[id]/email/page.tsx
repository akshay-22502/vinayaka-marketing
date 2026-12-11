import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmailPreview } from "@/components/admin/EmailPreview";
import { PageHeader } from "@/components/admin/PageHeader";
import { BuyerEmailSender } from "@/components/admin/BuyerEmailSender";
import {
  AUDIENCE_COLUMNS,
  CAMPAIGN_REPLY_TO,
  RECIPIENT_PEOPLE_COLUMNS,
  emailRecipients,
  fillMergeTags,
  mergeValuesFor,
  type AudienceBuyer,
  type RecipientPerson,
} from "@/lib/admin/campaigns";
import { loadQuotationOptions } from "@/lib/admin/quotation-options";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import type { TemplateRow } from "@/lib/campaigns/audience";
import { NOT_CONFIGURED_MESSAGE, campaignFrom, campaignSendingReady } from "@/lib/campaigns/sender";
import type { EmailAttachmentRef } from "@/lib/email/attachments";
import { mailboxSendingReady } from "@/lib/email/reply";
import { env } from "@/lib/env";
import { sendOwnEmailToBuyer, sendTemplateToBuyer } from "../../../campaigns/actions";

export const metadata: Metadata = { title: "Email buyer" };

/** The "template" choice that means writing the email yourself. */
const OWN = "own";

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
export const maxDuration = 60;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const stepHeading = "text-lg font-semibold text-navy";
const card = "block rounded-lg border px-4 py-3";

/**
 * Email this buyer: choose who gets it, then a template (check the preview) or write your own,
 * add attachments (files, or a quotation from Quote maker as PDF), send. `?quotation=<id>` (from a
 * quotation's page) starts a written email with that quotation attached.
 */
export default async function EmailBuyerPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("buyers", "view");
  const { id } = await params;
  const query = await searchParams;
  if (!UUID_PATTERN.test(id)) notFound();

  const [buyerResult, templatesResult, peopleResult, quotations] = await Promise.all([
    supabase.from("wholesale_buyers").select(AUDIENCE_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("email_templates").select("id, name, subject, html, updated_at").order("name").order("id"),
    supabase.from("people").select(RECIPIENT_PEOPLE_COLUMNS).eq("buyer_id", id),
    loadQuotationOptions(supabase, { buyerIds: [id], onlyBuyers: true }),
  ]);
  if (peopleResult.error) throw new Error(`Could not load the buyer's people: ${peopleResult.error.message}`);
  if (buyerResult.error) throw new Error(`Could not load the buyer: ${buyerResult.error.message}`);
  if (templatesResult.error) throw new Error(`Could not load templates: ${templatesResult.error.message}`);
  if (!buyerResult.data) notFound();
  const buyer = buyerResult.data as AudienceBuyer;
  const templates = (templatesResult.data ?? []) as TemplateRow[];

  const quotationParam = one(query.quotation);
  const startQuotation = quotations.find((entry) => entry.id === quotationParam) ?? null;
  const chosen = one(query.template) ?? (startQuotation ? OWN : undefined);
  const own = chosen === OWN;
  const template = own ? null : (templates.find((entry) => entry.id === chosen) ?? null);
  const recipients = emailRecipients(buyer, (peopleResult.data ?? []) as RecipientPerson[]);
  const wanted = one(query.to);
  // The chosen recipient, else the company email, else the first person with an email.
  const recipient = recipients.find((entry) => entry.key === wanted) ?? recipients[0] ?? null;
  const to = recipient?.email ?? null;
  const ready = campaignSendingReady();
  const ownReady = mailboxSendingReady();
  const from = campaignFrom();
  const values = mergeValuesFor({ ...buyer, contact_person: recipient?.contactPerson ?? buyer.contact_person }, env.NEXT_PUBLIC_SITE_URL);
  const link = (templateId: string | undefined, recipientKey: string | undefined) => {
    const parts = [
      templateId ? `template=${templateId}` : "",
      recipientKey ? `to=${recipientKey}` : "",
      startQuotation ? `quotation=${startQuotation.id}` : "",
    ].filter(Boolean);
    return `/admin/buyers/${buyer.id}/email${parts.length ? `?${parts.join("&")}` : ""}`;
  };

  const startAttachments: EmailAttachmentRef[] = startQuotation ? [{ kind: "quotation", id: startQuotation.id, name: startQuotation.label }] : [];
  const quoteNumber = startQuotation?.label.split(" · ")[0];
  const greetingName = recipient?.contactPerson?.trim();
  const ownSubject = quoteNumber ? `Quotation ${quoteNumber} from TerraTechBharat` : "";
  const ownBody = quoteNumber
    ? `Dear ${greetingName || "Sir/Madam"},\n\nPlease find attached our quotation ${quoteNumber}.\n\nPlease let us know if you have any questions.\n\nBest regards,\nTerraTechBharat`
    : `Dear ${greetingName || "Sir/Madam"},\n\n\n\nBest regards,\nTerraTechBharat`;

  return (
    <>
      <Link href={`/admin/buyers/${buyer.id}`} className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to {buyer.company}
      </Link>
      <div className="mt-3">
        <PageHeader title="Send an email" intro={`To ${buyer.company}.`} />
      </div>

      {!ready ? (
        <p role="alert" className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {NOT_CONFIGURED_MESSAGE} You can still choose a template and preview it.
        </p>
      ) : null}

      {!to ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          Nobody at this buyer has a valid email address. Add one to the company or to a person on the buyer&apos;s page first.
        </p>
      ) : buyer.email_opt_out ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          This buyer unsubscribed from our emails, so you can&apos;t send them a template.
        </p>
      ) : (
        <>
          <section aria-labelledby="step-recipient" className="mt-8">
            <h2 id="step-recipient" className={stepHeading}>
              1. Choose who gets it
            </h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {recipients.map((entry) => {
                const active = entry.key === recipient?.key;
                return (
                  <li key={entry.key}>
                    <Link
                      href={link(template?.id, entry.key)}
                      aria-current={active ? "true" : undefined}
                      className={`${card} ${active ? "border-navy bg-navy/5 ring-2 ring-navy" : "border-slate-300 bg-white hover:bg-slate-50"}`}
                    >
                      <span className="block font-semibold text-navy">{active ? "✓ " : ""}{entry.label}</span>
                      <span className="mt-0.5 block text-sm text-slate-600 [overflow-wrap:anywhere]">{entry.email}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-sm text-slate-600">
              The greeting uses the chosen person&apos;s name. To add someone, use People on the{" "}
              <Link href={`/admin/buyers/${buyer.id}`} className="font-semibold text-navy underline underline-offset-4">
                buyer&apos;s page
              </Link>
              .
            </p>
          </section>

          <section aria-labelledby="step-template" className="mt-10">
            <h2 id="step-template" className={stepHeading}>
              2. Choose a template, or write your own
            </h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              <li>
                <Link
                  href={link(OWN, recipient?.key)}
                  aria-current={own ? "true" : undefined}
                  className={`${card} ${own ? "border-navy bg-navy/5 ring-2 ring-navy" : "border-slate-300 bg-white hover:bg-slate-50"}`}
                >
                  <span className="block font-semibold text-navy">{own ? "✓ " : ""}Write your own email</span>
                  <span className="mt-0.5 block text-sm text-slate-600">Your own subject and message, for example to send a quotation.</span>
                </Link>
              </li>
            </ul>
            {templates.length === 0 ? (
              <p className="mt-2 text-slate-700">
                There are no templates yet.{" "}
                <Link href="/admin/campaigns/templates/new" className="font-semibold text-navy underline underline-offset-4">
                  Add one
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {templates.map((entry) => {
                  const active = entry.id === template?.id;
                  return (
                    <li key={entry.id}>
                      <Link
                        href={link(entry.id, recipient?.key)}
                        aria-current={active ? "true" : undefined}
                        className={`${card} ${active ? "border-navy bg-navy/5 ring-2 ring-navy" : "border-slate-300 bg-white hover:bg-slate-50"}`}
                      >
                        <span className="block font-semibold text-navy">{active ? "✓ " : ""}{entry.name}</span>
                        <span className="mt-0.5 block text-sm text-slate-600 [overflow-wrap:anywhere]">{entry.subject}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {own ? (
            <section aria-labelledby="step-own" className="mt-10">
              <h2 id="step-own" className={stepHeading}>
                3. Write it and send
              </h2>
              <p className="mt-1 text-sm text-slate-700">
                The email is noted on the buyer&apos;s page. A buyer who was Not contacted moves to Contacted.
              </p>
              <div className="mt-3">
                {ownReady ? (
                  <BuyerEmailSender
                    key={`${recipient?.key}-${startQuotation?.id ?? ""}`}
                    mode="own"
                    buyerId={buyer.id}
                    recipientKey={recipient?.key ?? "company"}
                    to={to}
                    from={from}
                    quotations={quotations}
                    initialAttachments={startAttachments}
                    initialSubject={ownSubject}
                    initialBody={ownBody}
                    action={sendOwnEmailToBuyer}
                  />
                ) : (
                  <p className="text-sm font-semibold text-amber-900">Sending is off until email sending is set up (SMTP_PASSWORD on Vercel).</p>
                )}
              </div>
            </section>
          ) : null}

          {template ? (
            <>
              <section aria-labelledby="step-preview" className="mt-10">
                <h2 id="step-preview" className={stepHeading}>
                  3. Check the preview
                </h2>
                <dl className="mt-4 space-y-1 rounded-lg border border-slate-200 bg-white p-4 text-sm [overflow-wrap:anywhere]">
                  <div>
                    <dt className="inline font-semibold text-slate-700">From: </dt>
                    <dd className="inline text-slate-900">{from}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-700">Replies go to: </dt>
                    <dd className="inline text-slate-900">{CAMPAIGN_REPLY_TO}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-700">To: </dt>
                    <dd className="inline text-slate-900">{to}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-700">Subject: </dt>
                    <dd className="inline text-slate-900">{fillMergeTags(template.subject, values, { html: false })}</dd>
                  </div>
                </dl>
                <div className="mt-4">
                  <EmailPreview html={fillMergeTags(template.html, values, { html: true })} title={`Preview of ${template.name} for ${buyer.company}`} />
                </div>
              </section>

              <section aria-labelledby="step-send" className="mt-10">
                <h2 id="step-send" className={stepHeading}>
                  4. Attach and send
                </h2>
                <p className="mt-1 text-sm text-slate-700">
                  The email is noted on the buyer&apos;s page. A buyer who was Not contacted moves to Contacted.
                </p>
                <div className="mt-3">
                  {ready ? (
                    <BuyerEmailSender
                      key={`${recipient?.key}-${template.id}`}
                      mode="template"
                      buyerId={buyer.id}
                      templateId={template.id}
                      recipientKey={recipient?.key ?? "company"}
                      to={to}
                      from={from}
                      quotations={quotations}
                      initialAttachments={startAttachments}
                      action={sendTemplateToBuyer}
                    />
                  ) : (
                    <p className="text-sm font-semibold text-amber-900">Sending is off until email sending is set up (SMTP_PASSWORD on Vercel).</p>
                  )}
                </div>
              </section>
            </>
          ) : null}
        </>
      )}
    </>
  );
}
