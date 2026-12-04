import { COMPARISON_STATUS_LABELS, QUOTE_STATUS_LABELS, type ComparisonStatus, type QuoteStatus } from "@/lib/admin/supplier-quotes";

// Labels for where a comparison or a supplier's quote is. The text carries the meaning; the colour only helps.

const badge = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold";

const COMPARISON_CLASSES: Record<ComparisonStatus, string> = {
  open: "bg-sky-100 text-sky-900",
  decided: "bg-green-100 text-green-900",
  closed: "bg-slate-200 text-slate-800",
};

const QUOTE_CLASSES: Record<QuoteStatus, string> = {
  received: "bg-slate-200 text-slate-800",
  shortlisted: "bg-amber-100 text-amber-900",
  accepted: "bg-green-100 text-green-900",
  rejected: "bg-red-100 text-red-900",
};

export function ComparisonStatusBadge({ status }: { status: string }) {
  const known = status in COMPARISON_CLASSES;
  return (
    <span className={`${badge} ${known ? COMPARISON_CLASSES[status as ComparisonStatus] : "bg-slate-200 text-slate-800"}`}>
      {known ? COMPARISON_STATUS_LABELS[status as ComparisonStatus] : status}
    </span>
  );
}

export function QuoteStatusBadge({ status }: { status: string }) {
  const known = status in QUOTE_CLASSES;
  return (
    <span className={`${badge} ${known ? QUOTE_CLASSES[status as QuoteStatus] : "bg-slate-200 text-slate-800"}`}>
      {known ? QUOTE_STATUS_LABELS[status as QuoteStatus] : status}
    </span>
  );
}
