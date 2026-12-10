import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmailPreview } from "@/components/admin/EmailPreview";
import { PageHeader } from "@/components/admin/PageHeader";
import { SendCampaignConfirm } from "@/components/admin/SendCampaignConfirm";
import { CAMPAIGN_REPLY_TO, fillMergeTags, firstEmail, mergeValuesFor } from "@/lib/admin/campaigns";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { CAMPAIGN_COLUMNS, loadAudience, type CampaignRow, type TemplateRow } from "@/lib/campaigns/audience";
import { NOT_CONFIGURED_MESSAGE, campaignFrom, campaignSendingReady } from "@/lib/campaigns/sender";
import { env } from "@/lib/env";
import { sendCampaign } from "../../actions";

export const metadata: Metadata = { title: "Send campaign" };
// Sending runs in this page's Server Action; give it time for the mail server and the bookkeeping.
export const maxDuration = 60;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

const stepHeading = "text-lg font-semibold text-navy";
const card = "block rounded-lg border px-4 py-3";

export default async function SendCampaignPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("campaigns", "view");
  const { id } = await params;
  const query = await searchParams;
  if (!UUID_PATTERN.test(id)) notFound();

  const [campaignResult, templatesResult] = await Promise.all([
    supabase.from("email_campaigns").select(CAMPAIGN_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("email_templates").select("id, name, subject, html, updated_at").order("name").order("id"),
  ]);
  if (campaignResult.error) throw new Error(`Could not load the campaign: ${campaignResult.error.message}`);
  if (templatesResult.error) throw new Error(`Could not load templates: ${templatesResult.error.message}`);
  if (!campaignResult.data) notFound();
  const campaign = campaignResult.data as CampaignRow;
  const templates = (templatesResult.data ?? []) as TemplateRow[];
  const audience = await loadAudience(supabase, campaign);

  const chosenId = one(query.template) || (campaign.template_id ?? "");
  const template = templates.find((entry) => entry.id === chosenId) ?? null;
  const previewBuyer = audience.ready.find((buyer) => buyer.id === one(query.buyer)) ?? audience.ready[0] ?? null;
  const ready = campaignSendingReady();
  const from = campaignFrom();

  const values = previewBuyer ? mergeValuesFor(previewBuyer, env.NEXT_PUBLIC_SITE_URL, campaign.audience) : null;
  const forSuppliers = campaign.audience === "suppliers";
  const noun = (n: number) => (forSuppliers ? (n === 1 ? "supplier" : "suppliers") : n === 1 ? "buyer" : "buyers");
  const sendHref = (templateId: string, buyerId?: string) =>
    `/admin/campaigns/${campaign.id}/send?template=${templateId}${buyerId ? `&buyer=${buyerId}` : ""}`;

  return (
    <>
      <Link href={`/admin/campaigns/${campaign.id}`} className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to {campaign.name}
      </Link>
      <div className="mt-3">
        <PageHeader title="Send campaign" intro={`${campaign.name}: ${audience.ready.length} ${noun(audience.ready.length)} will get it.`} />
      </div>

      {!ready ? (
        <p role="alert" className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {NOT_CONFIGURED_MESSAGE} You can still choose a template and preview it.
        </p>
      ) : null}

      {audience.ready.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          No {noun(2)} to send to: every match has had this campaign, had another email from us in the last 24 hours,
          unsubscribed or has no email address.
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
                        href={sendHref(entry.id, previewBuyer?.id)}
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

          {template && values && previewBuyer ? (
            <>
              <section aria-labelledby="step-preview" className="mt-10">
                <h2 id="step-preview" className={stepHeading}>
                  2. Check the preview
                </h2>
                <form method="get" action={`/admin/campaigns/${campaign.id}/send`} className="mt-3 flex max-w-xl flex-wrap items-end gap-2">
                  <input type="hidden" name="template" value={template.id} />
                  <div className="min-w-0 flex-1">
                    <label htmlFor="preview-buyer" className="text-sm font-semibold text-slate-800">
                      Preview as
                    </label>
                    <select
                      id="preview-buyer"
                      name="buyer"
                      defaultValue={previewBuyer.id}
                      className="mt-1.5 block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm"
                    >
                      {audience.ready.map((buyer) => (
                        <option key={buyer.id} value={buyer.id}>
                          {buyer.company}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" className="btn btn-secondary">
                    Show
                  </button>
                </form>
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
                    <dd className="inline text-slate-900">{firstEmail(previewBuyer.email)}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-700">Subject: </dt>
                    <dd className="inline text-slate-900">{fillMergeTags(template.subject, values, { html: false })}</dd>
                  </div>
                </dl>
                <div className="mt-4">
                  <EmailPreview html={fillMergeTags(template.html, values, { html: true })} title={`Preview of ${template.name} for ${previewBuyer.company}`} />
                </div>
              </section>

              <section aria-labelledby="step-send" className="mt-10">
                <h2 id="step-send" className={stepHeading}>
                  3. Send
                </h2>
                <p className="mt-1 text-sm text-slate-700">
                  {forSuppliers
                    ? "Each supplier gets their own copy with their name and an unsubscribe link."
                    : "Each buyer gets their own copy with their name and an unsubscribe link. Buyers who were Not contacted move to Contacted."}
                </p>
                <div className="mt-3">
                  {ready ? (
                    <SendCampaignConfirm campaignId={campaign.id} templateId={template.id} count={audience.ready.length} from={from} action={sendCampaign} noun={forSuppliers ? "supplier" : "buyer"} />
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
