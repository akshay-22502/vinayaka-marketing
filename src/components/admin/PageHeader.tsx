import type { ReactNode } from "react";

/**
 * Title row for an admin page: the h1 with the optional button beside it (also on a phone, so the
 * list starts higher up the screen), then a line of help under both.
 */
export function PageHeader({ title, intro, action }: { title: string; intro?: string; action?: ReactNode }) {
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="admin-title min-w-0 break-words">{title}</h1>
        {action ? <div className="page-action flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      {intro ? <p className="mt-1.5 max-w-[65ch] text-sm text-slate-600 sm:text-[15px]">{intro}</p> : null}
    </div>
  );
}
