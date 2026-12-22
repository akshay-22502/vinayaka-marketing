import Link from "next/link";
import type { ReactNode } from "react";

export type Column<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  /** Left out on phones, where the table has to stay narrow. */
  hideOnMobile?: boolean;
};

type Props<T> = {
  rows: T[];
  columns: Column<T>[];
  /** Where a row's edit screen is. The first column links there. */
  editHref: (row: T) => string;
  /** Names the table for screen readers. */
  caption: string;
  emptyMessage?: string;
};

const cell = "px-3 py-3 align-top text-sm text-ink";

function StatusBadge({ published }: { published: boolean }) {
  return published ? (
    <span className="badge bg-green-100  text-green-900">Published</span>
  ) : (
    <span className="badge bg-slate-200  text-ink">Draft</span>
  );
}

/**
 * The list view every content section uses: the columns it is given (the first one links to the
 * edit screen), then the sort order and a Published / Draft badge. Rows come ordered by the caller
 * (sort order, then name).
 */
export function EntityTable<T extends { id: string; published: boolean; sort_order: number }>({
  rows,
  columns,
  editHref,
  caption,
  emptyMessage = "Nothing here yet.",
}: Props<T>) {
  if (rows.length === 0) {
    return (
      <p className="admin-empty">{emptyMessage}</p>
    );
  }

  return (
    <div className="admin-table-wrap">
      <table className="w-full min-w-0 border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-rule bg-tint">
          <tr>
            {columns.map((column) => (
              <th
                key={column.header}
                scope="col"
                className={`px-3 py-2.5 text-[13px] font-semibold text-mute ${column.hideOnMobile ? "hidden sm:table-cell" : ""}`}
              >
                {column.header}
              </th>
            ))}
            <th scope="col" className="px-3 py-2.5 text-[13px] font-semibold text-mute">
              Sort
            </th>
            <th scope="col" className="px-3 py-2.5 text-[13px] font-semibold text-mute">
              Status
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule bg-white">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-tint">
              {columns.map((column, index) => (
                <td key={column.header} className={`${cell} min-w-0 break-words ${column.hideOnMobile ? "hidden sm:table-cell" : ""}`}>
                  {index === 0 ? (
                    <Link href={editHref(row)} className="font-semibold text-navy underline underline-offset-4 hover:text-navy/80">
                      {column.cell(row)}
                    </Link>
                  ) : (
                    column.cell(row)
                  )}
                </td>
              ))}
              <td className={`${cell} tabular-nums`}>{row.sort_order}</td>
              <td className={cell}>
                <StatusBadge published={row.published} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
