import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { BUYER_STATUS_LABELS } from "@/lib/admin/buyers";
import { campaignAudienceText } from "@/lib/admin/campaigns";
import { CampaignStatusBadge } from "@/components/admin/CampaignStatusBadge";
import { requireAdmin } from "@/lib/admin/require-admin";
import { CAMPAIGN_COLUMNS, type CampaignRow } from "@/lib/campaigns/audience";
import { loadEmailStats } from "@/lib/campaigns/email-stats";
import { formatRate, type EmailStats } from "@/lib/campaigns/open-tracking";
import { formatDateIst } from "@/lib/format";

export const metadata: Metadata = { title: "Campaigns" };

const cell = "px-3 py-3 align-top text-sm text-slate-700";
const headCell = "px-3 py-2.5 text-[13px] font-semibold text-slate-600";

export default async function CampaignsPage() {
  const { supabase } = await requireAdmin("campaigns", "view");
  const listed = await supabase.from("email_campaigns").select(CAMPAIGN_COLUMNS).order("created_at", { ascending: false });
  if (listed.error) throw new Error(`Could not load campaigns: ${listed.error.message}`);
  const rows = (listed.data ?? []) as CampaignRow[];

  // Sent, opened and clicked per campaign. A failed lookup only leaves the columns empty.
  let stats = new Map<string, EmailStats>();
  if (rows.length > 0) {
    try {
      stats = (await loadEmailStats(supabase)).byCampaign;
    } catch (error) {
      console.error(error);
    }
  }
  /** "12 · 40%", or "–" before any tracked email went out. */
  const rateCell = (row: EmailStats | undefined, count: "opened" | "clicked") => {
    if (!row || row.tracked === 0) return "–";
    return `${row[count]} · ${formatRate(count === "opened" ? row.openRate : row.clickRate)}`;
  };

  return (
    <>
      <PageHeader
        title="Campaigns"
        intro="Email your wholesale buyers, or your suppliers, from info@terratechbharat.com. Each campaign picks buyers by country and status, or suppliers by country."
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
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          There are no campaigns yet. Create one, then press Send campaign to choose a template and preview it.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-0 border-collapse text-left">
            <caption className="sr-only">Campaigns, newest first</caption>
            <thead className="border-b border-slate-200 bg-slate-50">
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
                <th scope="col" className={`${headCell} text-right`}>
                  Opened
                </th>
                <th scope="col" className={`${headCell} hidden text-right sm:table-cell`}>
                  Clicked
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
                      {campaignAudienceText(row, BUYER_STATUS_LABELS)}
                    </span>
                  </td>
                  <td className={cell}>
                    <CampaignStatusBadge status={row.status} />
                    {row.last_sent_at ? <span className="mt-1 block text-xs text-slate-600">{formatDateIst(row.last_sent_at)}</span> : null}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>{stats.get(row.id)?.sent ?? 0}</td>
                  <td className={`${cell} whitespace-nowrap text-right tabular-nums`}>{rateCell(stats.get(row.id), "opened")}</td>
                  <td className={`${cell} hidden whitespace-nowrap text-right tabular-nums sm:table-cell`}>{rateCell(stats.get(row.id), "clicked")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 ? (
        <p className="mt-3 max-w-3xl text-sm text-slate-600">
          Opened and clicked count only emails sent with tracking. Opens are approximate: Apple Mail opens every email by itself, and
          some inboxes block images. Clicks are more reliable.
        </p>
      ) : null}
    </>
  );
}
