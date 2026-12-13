import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { BUYER_STATUS_LABELS } from "@/lib/admin/buyers";
import { campaignAudienceText } from "@/lib/admin/campaigns";
import { requireAdmin } from "@/lib/admin/require-admin";
import { WHATSAPP_CAMPAIGN_COLUMNS, type WhatsappCampaignRow } from "@/lib/campaigns/whatsapp-audience";
import { formatDateIst } from "@/lib/format";

export const metadata: Metadata = { title: "WhatsApp campaigns" };

const cell = "px-3 py-3 align-top text-sm text-slate-700";
const headCell = "px-3 py-2.5 text-[13px] font-semibold text-slate-600";

export default async function WhatsappCampaignsPage() {
  const { supabase } = await requireAdmin("campaigns", "view");
  const [listed, recipients, types] = await Promise.all([
    supabase.from("whatsapp_campaigns").select(WHATSAPP_CAMPAIGN_COLUMNS).order("created_at", { ascending: false }),
    supabase.from("whatsapp_campaign_recipients").select("campaign_id, sent_at"),
    supabase.from("buyer_types").select("id, name"),
  ]);
  const typeNames = new Map(((types.data ?? []) as { id: string; name: string }[]).map((type) => [type.id, type.name]));
  if (listed.error) throw new Error(`Could not load WhatsApp campaigns: ${listed.error.message}`);
  if (recipients.error) throw new Error(`Could not load who was messaged: ${recipients.error.message}`);
  const rows = (listed.data ?? []) as WhatsappCampaignRow[];
  const counts = new Map<string, { sent: number; last: string }>();
  for (const row of (recipients.data ?? []) as { campaign_id: string; sent_at: string }[]) {
    const entry = counts.get(row.campaign_id) ?? { sent: 0, last: row.sent_at };
    entry.sent += 1;
    if (row.sent_at > entry.last) entry.last = row.sent_at;
    counts.set(row.campaign_id, entry);
  }

  return (
    <>
      <PageHeader
        title="WhatsApp campaigns"
        intro="Message the buyers, or suppliers, who have a WhatsApp number. Each contact gets a button that opens WhatsApp on your phone with the message filled in: you tap Send, and it is logged here and on the buyer."
        action={
          <Link href="/admin/whatsapp/new" className="btn btn-primary">
            New WhatsApp campaign
          </Link>
        }
      />

      {rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          There are no WhatsApp campaigns yet. Create one: choose who it goes to and write the message.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-0 border-collapse text-left">
            <caption className="sr-only">WhatsApp campaigns, newest first</caption>
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th scope="col" className={headCell}>
                  Campaign
                </th>
                <th scope="col" className={`${headCell} text-right`}>
                  Messaged
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {rows.map((row) => {
                const count = counts.get(row.id);
                return (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className={`${cell} min-w-0 [overflow-wrap:anywhere]`}>
                      <Link href={`/admin/whatsapp/${row.id}`} className="font-semibold text-navy underline underline-offset-4">
                        {row.name}
                      </Link>
                      <span className="mt-1 block text-xs text-slate-600">
                        {campaignAudienceText(row, BUYER_STATUS_LABELS)}
                        {row.audience === "buyers" && row.buyer_type_ids.length > 0
                          ? ` · ${row.buyer_type_ids.map((id) => typeNames.get(id) ?? "deleted type").join(", ")}`
                          : ""}
                      </span>
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {count?.sent ?? 0}
                      {count ? <span className="mt-1 block text-xs text-slate-600">Last {formatDateIst(count.last)}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
