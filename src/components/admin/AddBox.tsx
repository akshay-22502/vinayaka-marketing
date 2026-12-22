"use client";

import { useId, useState, type ReactNode } from "react";

/** A form to add one more thing, folded to its button until it is needed. It stays open after saving, for the next one. */
export function AddBox({ title, startOpen = false, children }: { title: string; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <section aria-label={title} className={open ? "mt-4 rounded-md bg-tint p-4 sm:p-5" : "mt-4"}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((was) => !was)}
        className={open ? "flex min-h-11 w-full items-center justify-between gap-3 text-left font-semibold text-ink" : "btn-sm"}
      >
        {title}
        {open ? (
          <span aria-hidden="true" className="text-sm text-navy">
            Close
          </span>
        ) : null}
      </button>
      <div id={id} hidden={!open} className="mt-3">
        {children}
      </div>
    </section>
  );
}
