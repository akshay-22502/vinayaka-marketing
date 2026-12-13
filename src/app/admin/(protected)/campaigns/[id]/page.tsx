import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignStatusBadge } from "@/components/admin/CampaignStatusBadge";
import { AudienceSwitch } from "@/components/admin/AudienceSwitch";
import { CheckboxGroup } from "@/components/admin/CheckboxGroup";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { BUYER_STATUSES, BUYER_STATUS_LABELS } from "@/lib/admin/buyers";
import { CAMPAIGN_AUDIENCES, CAMPAIGN_AUDIENCE_LABELS, CAMPAIGN_COUNTRIES, campaignAudienceText, campaignCountryLabel, type AudienceBuyer } from "@/lib/admin/campaigns";
import { distinctCities } from "@/lib/admin/buyers";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { CAMPAIGN_COLUMNS, loadAudience, type CampaignRow } from "@/lib/campaigns/audience";
import { emailStats, formatRate } from "@/lib/campaigns/open-tracking";
import { formatDateTimeIst } from "@/lib/format";
import { deleteCampaign, saveCampaign } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type RecipientRow = {
  id: string;
  buyer_id: string | null;
  supplier_id: string | null;
  email: string;
  company: string;
  status: "sent" | "failed";
  error: string;
  sent_at: string;
  tracked: boolean;
  open_count: number;
  opened_at: string | null;
  click_count: number;
  clicked_at: string | null;
};

/** How far one sent email got: opened, clicked, or not tracked. */
function TrackingBadges({ row }: { row: RecipientRow }) {
  if (row.status !== "sent") return null;
  if (!row.tracked) return <span className="ml-2 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Not tracked</span>;
  return (
    <>
      <span
        className={`ml-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${row.opened_at ? "bg-sky-100 text-sky-900" : "bg-slate-100 text-slate-700"}`}
      >
        {row.opened_at ? (row.open_count > 1 ? `Opened ${row.open_count}×` : "Opened") : "Not opened yet"}
      </span>
      {row.clicked_at ? (
        <span className="ml-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
          {row.click_count > 1 ? `Clicked ${row.click_count}×` : "Clicked"}
        </span>
      ) : null}
    </>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New campaign" : "Campaign" };
}

type CampaignOption = { id: string; name: string };

const tickRow = "flex min-h-11 items-start gap-3 text-sm text-slate-800";
const tickBox = "mt-0.5 size-5 shrink-0 accent-navy";

/** "India · Not contacted · after 1. Intro · only buyers new to campaigns · replied left out". */
function targetingText(campaign: CampaignRow, campaigns: readonly CampaignOption[]): string {
  if (campaign.audience === "suppliers") return campaignAudienceText(campaign, BUYER_STATUS_LABELS);
  const parts = [campaignAudienceText(campaign, BUYER_STATUS_LABELS)];
  if (campaign.follows_campaign_id) parts.push(`only buyers who got "${campaigns.find((c) => c.id === campaign.follows_campaign_id)?.name ?? "another campaign"}"`);
  if (campaign.only_new) parts.push("only buyers new to campaigns");
  if (campaign.skip_replied) parts.push("buyers who replied left out");
  return parts.join(" · ");
}

function CampaignFields({
  campaign,
  supplierCountries,
  audience,
  campaigns,
}: {
  campaign: CampaignRow | null;
  supplierCountries: readonly string[];
  audience: string;
  campaigns: readonly CampaignOption[];
}) {
  return (
    <div key={campaign?.updated_at ?? "new"} className="space-y-6">
      <Field label="Campaign name" name="name" required maxLength={120} defaultValue={campaign?.name} hint="For example UAE traders intro, December 2026." />
      <AudienceSwitch
        initial={campaign?.audience ?? audience}
        buyerFields={
          <>
            <Field
              label="Buyer country (buyer campaigns)"
              name="country"
              type="select"
              defaultValue={campaign?.country ?? ""}
              options={[
                { value: "", label: "All countries" },
                ...CAMPAIGN_COUNTRIES.map((value) => ({ value, label: campaignCountryLabel(value) })),
              ]}
            />
            <CheckboxGroup
              legend="Send to buyers whose status is (buyer campaigns)"
              name="buyer_statuses"
              options={BUYER_STATUSES.map((status) => ({ value: status, label: BUYER_STATUS_LABELS[status] }))}
              selected={campaign?.buyer_statuses ?? ["not_contacted"]}
              hint="The company status, set by hand in each buyer's Company log. Buyers without an email address, and buyers who unsubscribed, are always left out."
            />
            <fieldset className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-800">Use the buyers&apos; campaign log (buyer campaigns)</legend>
              <Field
                label="Follow-up of"
                name="follows_campaign_id"
                type="select"
                defaultValue={campaign?.follows_campaign_id ?? ""}
                options={[
                  { value: "", label: "Not a follow-up" },
                  ...campaigns.filter((option) => option.id !== campaign?.id).map((option) => ({ value: option.id, label: `Only buyers who got "${option.name}"` })),
                ]}
                hint="For a series: step 2 goes only to buyers who got step 1."
              />
              <label className={tickRow}>
                <input type="checkbox" name="only_new" defaultChecked={campaign?.only_new ?? false} className={tickBox} />
                <span>
                  <span className="font-semibold">Only buyers no campaign has reached yet</span>
                  <span className="block text-slate-600">For an intro email, so nobody gets a first intro twice.</span>
                </span>
              </label>
              <label className={tickRow}>
                <input type="checkbox" name="skip_replied" defaultChecked={campaign?.skip_replied ?? true} className={tickBox} />
                <span>
                  <span className="font-semibold">Leave out buyers who replied</span>
                  <span className="block text-slate-600">Replied in their Campaign log or Email log.</span>
                </span>
              </label>
            </fieldset>
          </>
        }
        supplierFields={
          <Field
            label="Supplier country (supplier campaigns)"
            name="supplier_country"
            type="select"
            defaultValue={campaign?.supplier_country ?? ""}
            options={[{ value: "", label: "All countries" }, ...supplierCountries.map((value) => ({ value, label: value }))]}
          />
        }
      >
        <Field
          label="Send to"
          name="audience"
          type="select"
          defaultValue={campaign?.audience ?? audience}
          options={CAMPAIGN_AUDIENCES.map((value) => ({ value, label: CAMPAIGN_AUDIENCE_LABELS[value] }))}
          hint="Suppliers are the manufacturers in Admin > Suppliers."
        />
      </AudienceSwitch>
      <Field label="Notes" name="notes" type="textarea" rows={3} maxLength={2000} defaultValue={campaign?.notes} hint="Only you see these." />
    </div>
  );
}

function BuyerList({ buyers, basePath = "/admin/buyers" }: { buyers: AudienceBuyer[]; basePath?: string }) {
  return (
    <ul className="mt-2 divide-y divide-slate-200 rounded-md border border-slate-200 bg-white text-sm">
      {buyers.map((buyer) => (
        <li key={buyer.id} className="px-3 py-2 [overflow-wrap:anywhere]">
          <Link href={`${basePath}/${buyer.id}`} className="font-semibold text-navy underline underline-offset-4">
            {buyer.company}
          </Link>
          {buyer.email ? <span className="text-slate-600"> · {buyer.email}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export default async function CampaignPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("campaigns", "view");
  const { id } = await params;
  const query = await searchParams;

  // The countries written on suppliers, for the supplier country choice. A failed lookup only
  // leaves "All countries".
  const supplierCountryRows = await supabase.from("suppliers").select("country");
  if (supplierCountryRows.error) console.error("Could not load the supplier countries", supplierCountryRows.error);
  const supplierCountries = distinctCities(((supplierCountryRows.data ?? []) as { country: string }[]).map((row) => ({ city: row.country })));
  const audienceDefault = query.audience === "suppliers" ? "suppliers" : "buyers";

  // The buyer campaigns, for "Follow-up of". A failed lookup only leaves "Not a follow-up".
  const campaignRows = await supabase.from("email_campaigns").select("id, name").eq("audience", "buyers").order("name");
  if (campaignRows.error) console.error("Could not load the campaigns", campaignRows.error);
  const buyerCampaigns = (campaignRows.data ?? []) as CampaignOption[];

  if (id === "new") {
    return (
      <>
        <Link href="/admin/campaigns" className="text-sm font-semibold text-navy underline underline-offset-4">
          All campaigns
        </Link>
        <div className="mt-3">
          <PageHeader title="New campaign" intro="Choose who it goes to. You pick the email template and see a preview when you send it." />
        </div>
        <div className="mt-8 max-w-2xl">
          <EntityForm action={saveCampaign} listHref="/admin/campaigns" submitLabel="Save campaign">
            <CampaignFields campaign={null} supplierCountries={supplierCountries} audience={audienceDefault} campaigns={buyerCampaigns} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const loaded = await supabase.from("email_campaigns").select(CAMPAIGN_COLUMNS).eq("id", id).maybeSingle();
  if (loaded.error) throw new Error(`Could not load the campaign: ${loaded.error.message}`);
  if (!loaded.data) notFound();
  const campaign = loaded.data as CampaignRow;

  const [audience, recipientsResult] = await Promise.all([
    loadAudience(supabase, campaign),
    supabase
      .from("email_campaign_recipients")
      .select("id, buyer_id, supplier_id, email, company, status, error, sent_at, tracked, open_count, opened_at, click_count, clicked_at")
      .eq("campaign_id", id)
      .order("sent_at", { ascending: false })
      .order("company"),
  ]);
  if (recipientsResult.error) throw new Error(`Could not load who got this campaign: ${recipientsResult.error.message}`);
  const recipients = (recipientsResult.data ?? []) as RecipientRow[];
  const failed = recipients.filter((row) => row.status === "failed");
  const sent = recipients.filter((row) => row.status === "sent");
  const stats = emailStats(sent);

  // Just sent from the send page: ?sent=N&failed=M.
  const forSuppliers = campaign.audience === "suppliers";
  const noun = (n: number) => (forSuppliers ? (n === 1 ? "supplier" : "suppliers") : n === 1 ? "buyer" : "buyers");
  const memberPath = forSuppliers ? "/admin/suppliers" : "/admin/buyers";
  const justSent = typeof query.sent === "string" && /^\d{1,5}$/.test(query.sent) ? Number(query.sent) : null;
  const justFailed = typeof query.failed === "string" && /^\d{1,5}$/.test(query.failed) ? Number(query.failed) : 0;
  const justSkipped = typeof query.skipped === "string" && /^\d{1,5}$/.test(query.skipped) ? Number(query.skipped) : 0;

  return (
    <>
      <Link href="/admin/campaigns" className="text-sm font-semibold text-navy underline underline-offset-4">
        All campaigns
      </Link>
      <div className="mt-3">
        <PageHeader
          title={campaign.name}
          intro={targetingText(campaign, buyerCampaigns)}
          action={
            audience.ready.length > 0 ? (
              <Link href={`/admin/campaigns/${campaign.id}/send`} className="btn btn-primary">
                {campaign.last_sent_at ? `Send to ${audience.ready.length} more` : "Send campaign"}
              </Link>
            ) : null
          }
        />
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <CampaignStatusBadge status={campaign.status} />
        {campaign.last_sent_at ? <span>Last sent {formatDateTimeIst(campaign.last_sent_at)}</span> : null}
        {campaign.sent_subject ? <span className="[overflow-wrap:anywhere]">· Subject template: {campaign.sent_subject}</span> : null}
      </p>

      {justSent !== null ? (
        <div role="status" className="mt-4 rounded-lg border border-green-300 bg-green-50 p-4 text-green-900">
          <p className="font-semibold">
            Sent to {justSent} {noun(justSent)}.{justFailed > 0 ? ` ${justFailed} failed; see below why.` : ""}
            {justSkipped > 0 ? ` ${justSkipped} skipped because they had an email from us in the last 24 hours.` : ""}
          </p>
          {forSuppliers ? null : <p className="mt-1 text-sm">It is in each buyer&apos;s Campaign log. Their company status did not change.</p>}
        </div>
      ) : null}

      <section aria-labelledby="audience-heading" className="mt-8">
        <h2 id="audience-heading" className="text-lg font-semibold text-navy">
          Who it goes to
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ["Ready to email", audience.ready.length],
            ["Already emailed", audience.alreadySent.length],
            ["Emailed in last 24 h", audience.emailedToday.length],
            ["No email address", audience.noEmail.length],
            ["Unsubscribed", audience.optedOut.length],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-navy">{value}</dd>
            </div>
          ))}
        </dl>
        {audience.ready.length > 0 ? (
          <details className="mt-4">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-navy">
              {audience.ready.length === 1 ? `Show the ${noun(1)} who will get it` : `Show the ${audience.ready.length} ${noun(2)} who will get it`}
            </summary>
            <BuyerList buyers={audience.ready} basePath={memberPath} />
          </details>
        ) : null}
        {audience.noEmail.length > 0 ? (
          <details className="mt-2">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-navy">
              {audience.noEmail.length === 1 ? `Show the ${noun(1)}` : `Show the ${audience.noEmail.length} ${noun(2)}`} with no email address (call or WhatsApp instead)
            </summary>
            <BuyerList buyers={audience.noEmail} basePath={memberPath} />
          </details>
        ) : null}
      </section>

      {recipients.length > 0 ? (
        <section aria-labelledby="results-heading" className="mt-10">
          <h2 id="results-heading" className="text-lg font-semibold text-navy">
            Emails sent
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            {sent.length} sent{failed.length > 0 ? `, ${failed.length} failed (they are tried again next time you send)` : ""}.
          </p>
          {sent.length > 0 ? (
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Sent", String(stats.sent), "email-stat-sent"],
                ["Opened", String(stats.opened), "email-stat-opened"],
                ["Open rate", formatRate(stats.openRate), "email-stat-open-rate"],
                ["Clicked", stats.tracked > 0 ? `${stats.clicked} · ${formatRate(stats.clickRate)}` : "–", "email-stat-clicked"],
              ].map(([label, value, testId]) => (
                <div key={label} className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</dt>
                  <dd data-testid={testId} className="mt-1 text-2xl font-bold tabular-nums text-navy">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {sent.length > 0 ? (
            <p className="mt-2 text-xs text-slate-600">
              Opens are approximate: Apple Mail opens every email by itself, and some inboxes block images. A click also counts as an open.
              {stats.sent > stats.tracked
                ? ` ${stats.sent - stats.tracked} ${stats.sent - stats.tracked === 1 ? "email was" : "emails were"} sent before tracking was added and ${stats.sent - stats.tracked === 1 ? "is" : "are"} left out of the rates.`
                : ""}
            </p>
          ) : null}
          <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
            {recipients.map((row) => (
              <li key={row.id} className="px-3 py-2.5 [overflow-wrap:anywhere]">
                {row.buyer_id || row.supplier_id ? (
                  <Link
                    href={row.supplier_id ? `/admin/suppliers/${row.supplier_id}` : `/admin/buyers/${row.buyer_id}`}
                    className="font-semibold text-navy underline underline-offset-4"
                  >
                    {row.company}
                  </Link>
                ) : (
                  <span className="font-semibold text-slate-800">{row.company}</span>
                )}
                <span className="text-slate-600"> · {row.email}</span>
                <span className={`ml-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${row.status === "sent" ? "bg-green-100 text-green-900" : "bg-red-100 text-red-900"}`}>
                  {row.status === "sent" ? "Sent" : "Failed"}
                </span>
                <TrackingBadges row={row} />
                <span className="mt-0.5 block text-xs text-slate-500">{formatDateTimeIst(row.sent_at)}</span>
                {row.error ? <span className="mt-0.5 block text-xs text-red-800">{row.error}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="details-heading" className="mt-10 max-w-2xl">
        <h2 id="details-heading" className="text-lg font-semibold text-navy">
          Details
        </h2>
        <div className="mt-4">
          <EntityForm action={saveCampaign} id={campaign.id} listHref="/admin/campaigns" submitLabel="Save campaign">
            <CampaignFields campaign={campaign} supplierCountries={supplierCountries} audience={campaign.audience} campaigns={buyerCampaigns} />
          </EntityForm>
        </div>
        <DeleteButton id={campaign.id} name={campaign.name} noun="campaign" action={deleteCampaign} listHref="/admin/campaigns" />
      </section>
    </>
  );
}
