import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmailPreview } from "@/components/admin/EmailPreview";
import { PageHeader } from "@/components/admin/PageHeader";
import { SendBuyerEmailConfirm } from "@/components/admin/SendBuyerEmailConfirm";
import { AUDIENCE_COLUMNS, CAMPAIGN_REPLY_TO, fillMergeTags, firstEmail, mergeValuesFor, type AudienceBuyer } from "@/lib/admin/campaigns";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import type { TemplateRow } from "@/lib/campaigns/audience";
import { NOT_CONFIGURED_MESSAGE, campaignFrom, campaignSendingReady } from "@/lib/campaigns/sender";
import { env } from "@/lib/env";
import { sendTemplateToBuyer } from "../../../campaigns/actions";

export const metadata: Metadata = { title: "Email buyer" };
export const maxDuration = 60;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const stepHeading = "text-lg font-semibold text-navy";
const card = "block rounded-lg border px-4 py-3";

/** Send one of the email templates to this buyer: choose it, check the preview, send. */
export default async function EmailBuyerPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const query = await searchParams;
  if (!UUID_PATTERN.test(id)) notFound();

  const [buyerResult, templatesResult] = await Promise.all([
    supabase.from("wholesale_buyers").select(AUDIENCE_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("email_templates").select("id, name, subject, html, updated_at").order("name").order("id"),
  ]);
  if (buyerResult.error) throw new Error(`Could not load the buyer: ${buyerResult.error.message}`);
  if (templatesResult.error) throw new Error(`Could not load templates: ${templatesResult.error.message}`);
  if (!buyerResult.data) notFound();
  const buyer = buyerResult.data as AudienceBuyer;
  const templates = (templatesResult.data ?? []) as TemplateRow[];

  const chosen = Array.isArray(query.template) ? query.template[0] : query.template;
  const template = templates.find((entry) => entry.id === chosen) ?? null;
  const to = firstEmail(buyer.email);
  const ready = campaignSendingReady();
  const from = campaignFrom();
  const values = mergeValuesFor(buyer, env.NEXT_PUBLIC_SITE_URL);

  return (
    <>
      <Link href={`/admin/buyers/${buyer.id}`} className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to {buyer.company}
      </Link>
      <div className="mt-3">
        <PageHeader title="Send a template email" intro={`To ${buyer.company}${to ? ` (${to})` : ""}.`} />
      </div>

      {!ready ? (
        <p role="alert" className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {NOT_CONFIGURED_MESSAGE} You can still choose a template and preview it.
        </p>
      ) : null}

      {!to ? (
        <p className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
          This buyer has no valid email address. Add one on the buyer&apos;s page first.
        </p>
      ) : buyer.email_opt_out ? (
        <p className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
          This buyer unsubscribed from our emails, so you can&apos;t send them a template.
        </p>
      ) : (
        <>
          <section aria-labelledby="step-template" className="mt-8">
            <h2 id="step-template" className={stepHeading}>
              1. Choose a template
            </h2>
            {templates.length === 0 ? (
              <p className="mt-2 text-slate-700">
                There are no templates yet.{" "}
                <Link href="/admin/campaigns/templates/new" className="font-semibold text-navy underline underline-offset-4">
                  Add one
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {templates.map((entry) => {
                  const active = entry.id === template?.id;
                  return (
                    <li key={entry.id}>
                      <Link
                        href={`/admin/buyers/${buyer.id}/email?template=${entry.id}`}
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

          {template ? (
            <>
              <section aria-labelledby="step-preview" className="mt-10">
                <h2 id="step-preview" className={stepHeading}>
                  2. Check the preview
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
                  3. Send
                </h2>
                <p className="mt-1 text-sm text-slate-700">
                  The email is noted on the buyer&apos;s page. A buyer who was Not contacted moves to Contacted.
                </p>
                <div className="mt-3">
                  {ready ? (
                    <SendBuyerEmailConfirm buyerId={buyer.id} templateId={template.id} to={to} from={from} action={sendTemplateToBuyer} />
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
