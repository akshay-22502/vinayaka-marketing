import type { SpecGrid } from "@/lib/content/types";

type Props = {
  grid: SpecGrid;
  /** Names the table for screen readers, e.g. "PP Biaxial Geogrid specifications". */
  caption?: string;
  /** Index of the model to mark, when the page has a chosen grade. */
  selected?: number;
};

const MARKED = "bg-copper-wash font-bold text-navy";

/** A cell with no value shows a dash and is announced as "No value". */
function Cell({
  value,
  tone = "text-slate-900",
  className = "",
}: {
  value: string | null;
  /** Text colour for a cell that has a value. */
  tone?: string;
  className?: string;
}) {
  return value === null ? (
    <td aria-label="No value" className={`${className} text-slate-500`}>
      –
    </td>
  ) : (
    <td className={`${className} ${tone}`}>{value}</td>
  );
}

const CELL = "border-b border-slate-200 px-3 py-2.5 align-top";
const HEAD =
  "border-b-[1.5px] border-navy px-3 py-3 text-left text-sm font-bold text-navy";
// First column: pinned while scrolling sideways, narrow on phones so models stay in reach.
// It must be opaque or the cells scrolling underneath show through. Body cells take
// the row's (zebra) background with bg-inherit; the header row has no background of
// its own (it sits on <thead>), so its pinned cell sets one explicitly.
const PINNED = "sticky left-0 z-10 w-36 min-w-36 max-w-36 sm:w-64 sm:min-w-64 sm:max-w-64";

/**
 * Spec table: columns are Property, Unit, Test method, then one per model.
 * It scrolls sideways inside its own container (so the page never does), with
 * the Property column pinned while you scroll across the models. The container
 * can take keyboard focus, so arrow keys scroll it.
 */
export function SpecTable({ grid, caption = "Specifications", selected }: Props) {
  if (grid.rows.length === 0) return null;

  return (
    <div>
      {grid.models.length > 0 ? (
        <p className="mb-2 text-sm text-slate-600 sm:hidden">Swipe sideways to see every model.</p>
      ) : null}
      <div
        data-testid="spec-table-scroll"
        role="region"
        aria-label={`${caption} (scrolls sideways)`}
        tabIndex={0}
        className="overflow-x-auto border border-rule-strong bg-white"
      >
        <table className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-slate-100">
            <tr>
              <th scope="col" className={`${HEAD} ${PINNED} bg-slate-100 shadow-[1px_0_0_0_var(--color-slate-300)]`}>
                Property
              </th>
              <th scope="col" className={`${HEAD} whitespace-nowrap`}>
                Unit
              </th>
              <th scope="col" className={`${HEAD} whitespace-nowrap`}>
                Test method
              </th>
              {grid.models.map((model, column) => (
                <th key={`${column}-${model}`} scope="col" aria-current={column === selected || undefined} className={`${HEAD} min-w-24 whitespace-nowrap text-center ${column === selected ? "bg-copper text-white" : ""}`}>
                  {model}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row, index) => (
              <tr key={`${index}-${row.name}`} className="bg-white even:bg-slate-50">
                <th
                  scope="row"
                  className={`${CELL} ${PINNED} bg-inherit text-left font-medium text-slate-900 shadow-[1px_0_0_0_var(--color-slate-200)]`}
                >
                  {row.name}
                </th>
                <Cell value={row.unit} tone="text-slate-600" className={`${CELL} whitespace-nowrap`} />
                <Cell value={row.testMethod} tone="text-slate-600" className={`${CELL} whitespace-nowrap`} />
                {grid.models.map((model, column) => (
                  <Cell
                    key={`${column}-${model}`}
                    value={row.values[column] ?? null}
                    className={`${CELL} whitespace-nowrap text-center tabular-nums ${column === selected ? MARKED : ""}`}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
