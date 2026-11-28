import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { BUYER_STATUS_LABELS } from "@/lib/admin/buyers";
import { statusesText } from "@/lib/admin/campaigns";
import { CampaignStatusBadge } from "@/components/admin/CampaignStatusBadge";
import { requireAdmin } from "@/lib/admin/require-admin";
import { CAMPAIGN_COLUMNS, type CampaignRow } from "@/lib/campaigns/audience";
import { countryName, formatDateIst } from "@/lib/format";

export const metadata: Metadata = { title: "Campaigns" };

const cell = "px-3 py-3 align-top text-sm text-slate-700";
const headCell = "px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-700";

export default async function CampaignsPage() {
  const { supabase } = await requireAdmin();
  const listed = await supabase.from("email_campaigns").select(CAMPAIGN_COLUMNS).order("created_at", { ascending: false });
  if (listed.error) throw new Error(`Could not load campaigns: ${listed.error.message}`);
  const rows = (listed.data ?? []) as CampaignRow[];

  // How many buyers each campaign reached. A failed lookup only leaves the column at 0.
  const sentCount = new Map<string, number>();
  if (rows.length > 0) {
    const sent = await supabase.from("email_campaign_recipients").select("campaign_id").eq("status", "sent");
    if (sent.error) console.error("Could not count campaign emails", sent.error);
    for (const row of sent.data ?? []) sentCount.set(row.campaign_id as string, (sentCount.get(row.campaign_id as string) ?? 0) + 1);
  }

  return (
    <>
      <PageHeader
        title="Campaigns"
        intro="Email your wholesale buyers from info@terratechbharat.com. Each campaign picks buyers by country and status."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/campaigns/templates" className="btn btn-secondary">
              Templates
            </Link>
            <Link href="/admin/campaigns/new" className="btn btn-primary">
              New campaign
            </Link>
          </div>
        }
      />

      {rows.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
          There are no campaigns yet. Create one, then press Send campaign to choose a template and preview it.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-0 border-collapse text-left">
            <caption className="sr-only">Campaigns, newest first</caption>
            <thead className="bg-slate-100">
              <tr>
                <th scope="col" className={headCell}>
                  Campaign
                </th>
                <th scope="col" className={headCell}>
                  Status
                </th>
                <th scope="col" className={`${headCell} text-right`}>
                  Sent
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className={`${cell} min-w-0 [overflow-wrap:anywhere]`}>
                    <Link href={`/admin/campaigns/${row.id}`} className="font-semibold text-navy underline underline-offset-4">
                      {row.name}
                    </Link>
                    <span className="mt-1 block text-xs text-slate-600">
                      {row.country ? countryName(row.country) : "India and UAE"} · {statusesText(row.buyer_statuses, BUYER_STATUS_LABELS)}
                    </span>
                  </td>
                  <td className={cell}>
                    <CampaignStatusBadge status={row.status} />
                    {row.last_sent_at ? <span className="mt-1 block text-xs text-slate-600">{formatDateIst(row.last_sent_at)}</span> : null}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>{sentCount.get(row.id) ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
