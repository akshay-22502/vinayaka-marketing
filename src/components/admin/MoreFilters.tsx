"use client";

import { useState, type ReactNode } from "react";

/** The filters used less often, behind one button. Open from the start when one of them is on. */
export function MoreFilters({ activeCount, children }: { activeCount: number; children: ReactNode }) {
  const [open, setOpen] = useState(activeCount > 0);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((was) => !was)} className="inline-flex min-h-10 items-center rounded-md px-3 text-sm font-semibold text-navy hover:bg-tint">
        {open ? "Fewer filters" : "More filters"}
        {!open && activeCount > 0 ? ` (${activeCount} on)` : ""}
      </button>
      {open ? <div className="filter-row w-full">{children}</div> : null}
    </>
  );
}
