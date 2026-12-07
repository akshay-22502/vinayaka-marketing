import { QUOTATION_STATUS_LABELS, type QuotationStatus } from "@/lib/admin/quotations";

// Where a quotation to a buyer is. The text carries the meaning; the colour only helps.

const badge = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold";

const CLASSES: Record<QuotationStatus, string> = {
  draft: "bg-slate-200 text-slate-800",
  sent: "bg-sky-100 text-sky-900",
  accepted: "bg-green-100 text-green-900",
  lost: "bg-red-100 text-red-900",
};

export function QuotationStatusBadge({ status }: { status: string }) {
  const known = status in CLASSES;
  return (
    <span className={`${badge} ${known ? CLASSES[status as QuotationStatus] : "bg-slate-200 text-slate-800"}`}>
      {known ? QUOTATION_STATUS_LABELS[status as QuotationStatus] : status}
    </span>
  );
}
