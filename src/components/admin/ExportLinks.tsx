import { exportHref } from "@/lib/admin/list-export";

// "Download Excel" and "Download PDF" for a list page. Plain links (not next/link), so the phone's
// browser downloads the file the route sends instead of trying to show it as a page.

type Props = {
  /** The list's own address with its filters, e.g. /admin/buyers?country=IN. */
  listHref: string;
  /** How many rows the file will hold, for the label. */
  total: number;
  noun: string;
};

export function ExportLinks({ listHref, total, noun }: Props) {
  return (
    <div role="group" aria-label={`Download this list of ${noun}`} className="mt-4 flex flex-wrap items-center gap-2">
      <span className="text-sm font-semibold text-slate-700">
        Download {total === 1 ? `1 ${noun.replace(/s$/, "")}` : `all ${total} ${noun}`}:
      </span>
      <a href={exportHref(listHref, "xlsx")} download className="btn btn-secondary">
        Excel
      </a>
      <a href={exportHref(listHref, "pdf")} download className="btn btn-secondary">
        PDF
      </a>
    </div>
  );
}
