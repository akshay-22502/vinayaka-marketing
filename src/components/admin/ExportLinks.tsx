import { exportHref } from "@/lib/admin/list-export";

// "Download Excel" and "Download PDF" for a list page. Plain links (not next/link), so the phone's
// browser downloads the file the route sends instead of trying to show it as a page. No `download`
// attribute: when the session has not typed an export code lately, the route sends the admin to
// the code page instead, and that page must open, not be saved as a file.

type Props = {
  /** The list's own address with its filters, e.g. /admin/buyers?country=IN. */
  listHref: string;
  /** How many rows the file will hold, for the label. */
  total: number;
  noun: string;
};

export function ExportLinks({ listHref, total, noun }: Props) {
  return (
    <div role="group" aria-label={`Download this list of ${noun}`} className="flex flex-wrap items-center gap-2">
      <span className="hidden text-sm text-slate-600 sm:inline">
        Download {total === 1 ? `1 ${noun.replace(/s$/, "")}` : `all ${total} ${noun}`}:
      </span>
      <a href={exportHref(listHref, "xlsx")} className="btn-sm">
        <FileIcon />
        Excel
      </a>
      <a href={exportHref(listHref, "pdf")} className="btn-sm">
        <FileIcon />
        PDF
      </a>
    </div>
  );
}

function FileIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-4">
      <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 14v2h12v-2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
