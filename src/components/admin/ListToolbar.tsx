import Link from "next/link";
import type { ReactNode } from "react";
import { MoreFilters } from "./MoreFilters";

// Above a list: search (optional), the filters used every day, the rest behind "More filters",
// and Clear filters.

type Props = {
  /** The search form, if the list has one. */
  search?: ReactNode;
  /** FilterMenu buttons (or a Segmented control). */
  filters?: ReactNode;
  /** The filters used less often, and how many of them are on. */
  more?: { filters: ReactNode; activeCount: number };
  /** Where Clear filters goes; leave out when no filter is on. */
  clearHref?: string | null;
  /** How many filters are on, shown next to Clear filters. */
  activeCount?: number;
};

export function ListToolbar({ search, filters, more, clearHref, activeCount = 0 }: Props) {
  return (
    <section aria-label="Search and filters" className="list-toolbar">
      {search}
      {filters || clearHref ? (
        <div className={`filter-row ${search ? "mt-3" : ""}`}>
          {filters}
          {more ? <MoreFilters activeCount={more.activeCount}>{more.filters}</MoreFilters> : null}
          {clearHref ? (
            <Link
              href={clearHref}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-copper underline-offset-4 hover:underline"
            >
              Clear filters
              {activeCount > 0 ? <span className="sr-only">({activeCount} on)</span> : null}
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** The line between the filters and the table: how many rows, and the download buttons. */
export function ListSummary({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="text-sm text-mute tabular-nums">{children}</p>
      {actions}
    </div>
  );
}

/** A small set of choices shown side by side (People: All / At buyers / At suppliers). */
export function Segmented({ label, options }: { label: string; options: readonly { href: string; label: string; active: boolean }[] }) {
  return (
    <div role="group" aria-label={label} className="segmented">
      {options.map((option) => (
        <Link key={option.href + option.label} href={option.href} scroll={false} aria-current={option.active ? "true" : undefined}>
          {option.label}
        </Link>
      ))}
    </div>
  );
}
