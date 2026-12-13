import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AudienceSwitch } from "@/components/admin/AudienceSwitch";
import { CheckboxGroup } from "@/components/admin/CheckboxGroup";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { WhatsAppSendButton, WhatsAppUndoButton } from "@/components/admin/WhatsAppSendButton";
import { BUYER_STATUSES, BUYER_STATUS_LABELS, distinctCities } from "@/lib/admin/buyers";
import { CAMPAIGN_AUDIENCES, CAMPAIGN_AUDIENCE_LABELS, CAMPAIGN_COUNTRIES, campaignAudienceText, campaignCountryLabel } from "@/lib/admin/campaigns";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { DEFAULT_WHATSAPP_MESSAGE, WHATSAPP_MERGE_TAGS, WHATSAPP_MESSAGE_MAX, displayNumber, unknownWhatsappTags } from "@/lib/admin/whatsapp";
import { WHATSAPP_CAMPAIGN_COLUMNS, loadWhatsappAudience, type WhatsappCampaignRow } from "@/lib/campaigns/whatsapp-audience";
import { formatDateTimeIst } from "@/lib/format";
import { deleteWhatsappCampaign, markWhatsappSent, saveWhatsappCampaign, undoWhatsappSent } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type RecipientRow = { id: string; buyer_id: string | null; supplier_id: string | null; company: string; phone: string; sent_at: string };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New WhatsApp campaign" : "WhatsApp campaign" };
}

type BuyerTypeOption = { id: string; name: string };

/** "UAE · Not contacted · Contractor": the campaign's audience, with its buyer types. */
function audienceLine(campaign: WhatsappCampaignRow, types: readonly BuyerTypeOption[]): string {
  const text = campaignAudienceText(campaign, BUYER_STATUS_LABELS);
  if (campaign.audience === "suppliers" || campaign.buyer_type_ids.length === 0) return text;
  const names = campaign.buyer_type_ids.map((id) => types.find((type) => type.id === id)?.name ?? "deleted type");
  return `${text} · ${names.join(", ")}`;
}

function CampaignFields({
  campaign,
  supplierCountries,
  audience,
  buyerTypes,
}: {
  campaign: WhatsappCampaignRow | null;
  supplierCountries: readonly string[];
  audience: string;
  buyerTypes: readonly BuyerTypeOption[];
}) {
  return (
    <div key={campaign?.updated_at ?? "new"} className="space-y-6">
      <Field label="Campaign name" name="name" required maxLength={120} defaultValue={campaign?.name} hint="For example UAE contractors, December 2026." />
      <AudienceSwitch
        initial={campaign?.audience ?? audience}
        buyerFields={
          <>
            <Field
              label="Buyer country"
              name="country"
              type="select"
              defaultValue={campaign?.country ?? ""}
              options={[{ value: "", label: "All countries" }, ...CAMPAIGN_COUNTRIES.map((value) => ({ value, label: campaignCountryLabel(value) }))]}
            />
            <CheckboxGroup
              legend="Send to buyers whose status is"
              name="buyer_statuses"
              options={BUYER_STATUSES.map((status) => ({ value: status, label: BUYER_STATUS_LABELS[status] }))}
              selected={campaign?.buyer_statuses ?? ["not_contacted"]}
              hint="Companies marked as a scam are always left out."
            />
            {buyerTypes.length > 0 ? (
              <CheckboxGroup
                legend="Only these buyer types"
                name="buyer_type_ids"
                options={buyerTypes.map((type) => ({ value: type.id, label: type.name }))}
                selected={campaign?.buyer_type_ids ?? []}
                hint="Tick none to send to every type, including buyers with no type set."
              />
            ) : null}
          </>
        }
        supplierFields={
          <Field
            label="Supplier country"
            name="supplier_country"
            type="select"
            defaultValue={campaign?.supplier_country ?? ""}
            options={[{ value: "", label: "All countries" }, ...supplierCountries.map((value) => ({ value, label: value }))]}
            hint="Only countries you have suppliers in are listed. Companies marked as a scam are always left out."
          />
        }
      >
        <Field
          label="Send to"
          name="audience"
          type="select"
          defaultValue={campaign?.audience ?? audience}
          options={CAMPAIGN_AUDIENCES.map((value) => ({ value, label: CAMPAIGN_AUDIENCE_LABELS[value] }))}
        />
      </AudienceSwitch>
      <Field
        label="Message"
        name="message"
        type="textarea"
        rows={9}
        required
        maxLength={WHATSAPP_MESSAGE_MAX}
        defaultValue={campaign?.message ?? DEFAULT_WHATSAPP_MESSAGE}
        hint={`Plain text, as it will show in WhatsApp. You can use ${WHATSAPP_MERGE_TAGS.map((entry) => entry.tag).join(", ")}: each is filled in per contact. *bold* and _italic_ work as in WhatsApp.`}
      />
      <Field label="Notes" name="notes" type="textarea" rows={3} maxLength={2000} defaultValue={campaign?.notes} hint="Only you see these." />
    </div>
  );
}

export default async function WhatsappCampaignPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("campaigns", "view");
  const { id } = await params;
  const query = await searchParams;

  // The countries written on suppliers, for the supplier country choice. A failed lookup only leaves "All countries".
  const supplierCountryRows = await supabase.from("suppliers").select("country");
  if (supplierCountryRows.error) console.error("Could not load the supplier countries", supplierCountryRows.error);
  const supplierCountries = distinctCities(((supplierCountryRows.data ?? []) as { country: string }[]).map((row) => ({ city: row.country })));
  // The buyer types, for "Only these buyer types". A failed lookup only leaves the choice out.
  const typeRows = await supabase.from("buyer_types").select("id, name").order("sort_order").order("name");
  if (typeRows.error) console.error("Could not load the buyer types", typeRows.error);
  const buyerTypes = (typeRows.data ?? []) as BuyerTypeOption[];

  if (id === "new") {
    return (
      <>
        <Link href="/admin/whatsapp" className="text-sm font-semibold text-navy underline underline-offset-4">
          All WhatsApp campaigns
        </Link>
        <div className="mt-3">
          <PageHeader title="New WhatsApp campaign" intro="Choose who it goes to and write the message. After saving you get the list of contacts to message." />
        </div>
        <div className="mt-8 max-w-2xl">
          <EntityForm action={saveWhatsappCampaign} listHref="/admin/whatsapp" submitLabel="Save campaign">
            <CampaignFields campaign={null} supplierCountries={supplierCountries} audience={query.audience === "suppliers" ? "suppliers" : "buyers"} buyerTypes={buyerTypes} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const loaded = await supabase.from("whatsapp_campaigns").select(WHATSAPP_CAMPAIGN_COLUMNS).eq("id", id).maybeSingle();
  if (loaded.error) throw new Error(`Could not load the campaign: ${loaded.error.message}`);
  if (!loaded.data) notFound();
  const campaign = loaded.data as WhatsappCampaignRow;

  const [audience, recipientsResult] = await Promise.all([
    loadWhatsappAudience(supabase, campaign),
    supabase.from("whatsapp_campaign_recipients").select("id, buyer_id, supplier_id, company, phone, sent_at").eq("campaign_id", id).order("sent_at", { ascending: false }),
  ]);
  if (recipientsResult.error) throw new Error(`Could not load who was messaged: ${recipientsResult.error.message}`);
  const recipients = (recipientsResult.data ?? []) as RecipientRow[];
  const forSuppliers = campaign.audience === "suppliers";
  const memberPath = forSuppliers ? "/admin/suppliers" : "/admin/buyers";
  const typos = unknownWhatsappTags(campaign.message);

  return (
    <>
      <Link href="/admin/whatsapp" className="text-sm font-semibold text-navy underline underline-offset-4">
        All WhatsApp campaigns
      </Link>
      <div className="mt-3">
        <PageHeader title={campaign.name} intro={audienceLine(campaign, buyerTypes)} />
      </div>

      <dl className="mt-6 grid grid-cols-3 gap-3 sm:max-w-xl">
        {[
          ["To message", audience.ready.length],
          ["Messaged", recipients.length],
          ["No WhatsApp number", audience.noNumber.length],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white p-3">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-navy">{value}</dd>
          </div>
        ))}
      </dl>

      {typos.length > 0 ? (
        <p role="alert" className="mt-4 max-w-2xl rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          The message has {typos.join(", ")}, which is not a merge tag we know, so it would be sent as written. Fix it under Details below.
        </p>
      ) : null}

      <section aria-labelledby="to-message-heading" className="mt-8">
        <h2 id="to-message-heading" className="text-lg font-semibold text-navy">
          To message
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-700">
          Tap Open WhatsApp, check the message and tap Send in WhatsApp. Then come back here for the next one. The contact moves to Messaged when you tap the button.
        </p>
        {audience.ready.length === 0 ? (
          <p className="mt-4 text-slate-600">{recipients.length > 0 ? "Everyone in this campaign with a WhatsApp number has been messaged." : "Nobody in this campaign has a WhatsApp number."}</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
            {audience.ready.map((member) => (
              <li key={member.id} className="flex flex-wrap items-start justify-between gap-3 px-3 py-3">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <Link href={`${memberPath}/${member.id}`} className="font-semibold text-navy underline underline-offset-4">
                    {member.company}
                  </Link>
                  <span className="block text-xs text-slate-600">
                    {displayNumber(member.number)}
                    {member.contact_person ? ` · ${member.contact_person}` : ""}
                    {member.city ? ` · ${member.city}` : ""}
                  </span>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-semibold text-navy">Show message</summary>
                    <p className="mt-1 whitespace-pre-wrap rounded-md bg-[#e7f7ec] p-2 text-xs text-slate-800">{member.text}</p>
                  </details>
                </div>
                <WhatsAppSendButton campaignId={campaign.id} memberId={member.id} link={member.link} action={markWhatsappSent} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {recipients.length > 0 ? (
        <section aria-labelledby="messaged-heading" className="mt-10">
          <h2 id="messaged-heading" className="text-lg font-semibold text-navy">
            Messaged
          </h2>
          <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
            {recipients.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 [overflow-wrap:anywhere]">
                <div className="min-w-0">
                  {row.buyer_id || row.supplier_id ? (
                    <Link href={row.supplier_id ? `/admin/suppliers/${row.supplier_id}` : `/admin/buyers/${row.buyer_id}`} className="font-semibold text-navy underline underline-offset-4">
                      {row.company}
                    </Link>
                  ) : (
                    <span className="font-semibold text-slate-800">{row.company}</span>
                  )}
                  <span className="text-slate-600"> · {displayNumber(row.phone)}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{formatDateTimeIst(row.sent_at)}</span>
                </div>
                <WhatsAppUndoButton recipientId={row.id} action={undoWhatsappSent} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {audience.noNumber.length > 0 ? (
        <details className="mt-8">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-navy">
            Show the {audience.noNumber.length} with no WhatsApp or mobile number
          </summary>
          <p className="text-sm text-slate-600">Add a WhatsApp number (or mobile) on the company page and they show above.</p>
          <ul className="mt-2 divide-y divide-slate-200 rounded-md border border-slate-200 bg-white text-sm">
            {audience.noNumber.map((member) => (
              <li key={member.id} className="px-3 py-2 [overflow-wrap:anywhere]">
                <Link href={`${memberPath}/${member.id}`} className="font-semibold text-navy underline underline-offset-4">
                  {member.company}
                </Link>
                {member.whatsapp || member.mobile ? <span className="text-slate-600"> · {member.whatsapp || member.mobile} (not a usable number)</span> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <section aria-labelledby="details-heading" className="mt-10 max-w-2xl">
        <h2 id="details-heading" className="text-lg font-semibold text-navy">
          Details
        </h2>
        <div className="mt-4">
          <EntityForm action={saveWhatsappCampaign} id={campaign.id} listHref="/admin/whatsapp" submitLabel="Save campaign">
            <CampaignFields campaign={campaign} supplierCountries={supplierCountries} audience={campaign.audience} buyerTypes={buyerTypes} />
          </EntityForm>
        </div>
        <DeleteButton id={campaign.id} name={campaign.name} noun="campaign" action={deleteWhatsappCampaign} listHref="/admin/whatsapp" />
      </section>
    </>
  );
}
