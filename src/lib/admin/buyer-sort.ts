import { countryName } from "@/lib/format";
import { BUYER_PRIORITIES, BUYER_STATUSES, type BuyerFilters, type BuyerSort, type SortDirection } from "./buyers";

// How Admin > Buyers sorts by a column. Company sorts in the database (A to Z by name, as before).
// The others sort here, by what the column shows: country and type by name, priority high to low,
// status in the order a buyer usually moves. Buyers with nothing in the column come last either
// way, and ties go by company then id, so a buyer never moves between pages.

/** What a buyer needs for sorting: read for every matching buyer, then one page is shown. */
export const BUYER_SORT_COLUMNS = "id, company, country, buyer_types(name), priority, status";

export type BuyerSortRow = {
  id: string;
  company: string;
  country: string;
  buyer_types: { name: string } | null;
  priority: string | null;
  status: string;
};

/** What each column heading is called, and how the Sort menu names each way round. */
export const BUYER_SORT_LABELS: Record<BuyerSort, { column: string; asc: string; desc: string }> = {
  company: { column: "Company", asc: "Company, A to Z", desc: "Company, Z to A" },
  country: { column: "Country", asc: "Country, A to Z", desc: "Country, Z to A" },
  type: { column: "Type", asc: "Type, A to Z", desc: "Type, Z to A" },
  priority: { column: "Priority", asc: "Priority, high first", desc: "Priority, low first" },
  status: { column: "Status", asc: "Status, not contacted first", desc: "Status, not interested first" },
};

export function sortLabel(sort: BuyerSort, dir: SortDirection): string {
  return BUYER_SORT_LABELS[sort][dir];
}

/** Where a column heading's link goes: that column first way round, or the other way if it is already sorted by it. */
export function headingSort(filters: Pick<BuyerFilters, "sort" | "dir">, column: BuyerSort): { sort: BuyerSort; dir: SortDirection } {
  if (filters.sort === column) return { sort: column, dir: filters.dir === "asc" ? "desc" : "asc" };
  return { sort: column, dir: "asc" };
}

const text = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** The column's value as something to compare, or null when the buyer has nothing there. */
function key(row: BuyerSortRow, sort: BuyerSort): string | number | null {
  switch (sort) {
    case "company":
      return row.company.trim() || null;
    case "country":
      return row.country ? countryName(row.country) : null;
    case "type":
      return row.buyer_types?.name.trim() || null;
    case "priority": {
      const rank = (BUYER_PRIORITIES as readonly string[]).indexOf(row.priority ?? "");
      return rank === -1 ? null : rank;
    }
    case "status": {
      const rank = (BUYER_STATUSES as readonly string[]).indexOf(row.status);
      return rank === -1 ? null : rank;
    }
  }
}

function compareKeys(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return text.compare(String(a), String(b));
}

/** Sorts a copy of the rows by the column, blanks last, ties by company then id. */
export function sortBuyers<T extends BuyerSortRow>(rows: readonly T[], sort: BuyerSort, dir: SortDirection): T[] {
  const sign = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const ka = key(a, sort);
    const kb = key(b, sort);
    if (ka === null && kb !== null) return 1;
    if (kb === null && ka !== null) return -1;
    if (ka !== null && kb !== null) {
      const order = compareKeys(ka, kb);
      if (order !== 0) return order * sign;
    }
    const byCompany = text.compare(a.company, b.company);
    if (byCompany !== 0) return byCompany;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
