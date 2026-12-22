import { CAMPAIGN_STATUS_LABELS, type CampaignStatus } from "@/lib/admin/campaigns";

/** Draft, Sending or Sent. The text carries the meaning; the colour only helps. */
export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const classes = { draft: "bg-slate-200 text-slate-800", sending: "bg-amber-100 text-amber-900", sent: "bg-green-100 text-green-900" };
  return (
    <span className={`badge ${classes[status]}`}>
      {CAMPAIGN_STATUS_LABELS[status]}
    </span>
  );
}
