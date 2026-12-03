import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailStats, type EmailStats, type TrackedRow } from "@/lib/campaigns/open-tracking";

// Sent, opened and clicked counts for campaign emails, read from the recipients log (rows with
// status "sent"), for the dashboard and the campaigns list.

const PAGE = 1000;

type Row = TrackedRow & { campaign_id: string };

/** Every sent campaign email, page by page so a long log is never cut at the API's row limit. */
async function sentRows(supabase: SupabaseClient): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const result = await supabase
      .from("email_campaign_recipients")
      .select("campaign_id, tracked, opened_at, clicked_at")
      .eq("status", "sent")
      .order("id")
      .range(from, from + PAGE - 1);
    if (result.error) throw new Error(`Could not count campaign emails: ${result.error.message}`);
    const page = (result.data ?? []) as Row[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

/** All campaigns together, and each campaign by id. */
export async function loadEmailStats(supabase: SupabaseClient): Promise<{ total: EmailStats; byCampaign: Map<string, EmailStats> }> {
  const rows = await sentRows(supabase);
  const grouped = new Map<string, Row[]>();
  for (const row of rows) grouped.set(row.campaign_id, [...(grouped.get(row.campaign_id) ?? []), row]);
  return {
    total: emailStats(rows),
    byCampaign: new Map([...grouped].map(([id, list]) => [id, emailStats(list)])),
  };
}
