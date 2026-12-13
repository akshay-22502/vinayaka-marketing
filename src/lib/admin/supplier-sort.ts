import { BUYER_PRIORITIES, type SortDirection } from "./buyers";
import type { SupplierFilters, SupplierSort } from "./suppliers";

// How Admin > Suppliers sorts. The list is short, so a few light columns of every matching
// supplier are read and sorted here, then one page is loaded. Name and country sort A to Z,
// priority high to low, the dates newest first. Suppliers with nothing in the column come last
// either way, and ties go by name then id, so a supplier never moves between pages.

/** What a supplier needs for sorting. */
export const SUPPLIER_SORT_COLUMNS = "id, name, country, priority, created_at, updated_at";

export type SupplierSortRow = {
  id: string;
  name: string;
  country: string;
  priority: string | null;
  created_at: string;
  updated_at: string;
};

/** How the Sort menu names each way round ("asc" is the first way a heading sorts). */
export const SUPPLIER_SORT_LABELS: Record<SupplierSort, { column: string; asc: string; desc: string }> = {
  name: { column: "Supplier", asc: "Name, A to Z", desc: "Name, Z to A" },
  country: { column: "Country", asc: "Country, A to Z", desc: "Country, Z to A" },
  priority: { column: "Priority", asc: "Priority, high first", desc: "Priority, low first" },
  added: { column: "Added", asc: "Newest added first", desc: "Oldest added first" },
  updated: { column: "Updated", asc: "Recently updated first", desc: "Least recently updated first" },
};

export function supplierSortLabel(sort: SupplierSort, dir: SortDirection): string {
  return SUPPLIER_SORT_LABELS[sort][dir];
}

/** Where a column heading's link goes: that column first way round, or the other way if it is already sorted by it. */
export function supplierHeadingSort(filters: Pick<SupplierFilters, "sort" | "dir">, column: SupplierSort): { sort: SupplierSort; dir: SortDirection } {
  if (filters.sort === column) return { sort: column, dir: filters.dir === "asc" ? "desc" : "asc" };
  return { sort: column, dir: "asc" };
}

const text = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** The column's value as something to compare (smaller comes first), or null when the supplier has nothing there. */
function key(row: SupplierSortRow, sort: SupplierSort): string | number | null {
  switch (sort) {
    case "name":
      return row.name.trim() || null;
    case "country":
      return row.country.trim() || null;
    case "priority": {
      const rank = (BUYER_PRIORITIES as readonly string[]).indexOf(row.priority ?? "");
      return rank === -1 ? null : rank;
    }
    case "added":
    case "updated": {
      // Newest first: a later time gives a smaller key.
      const time = Date.parse(sort === "added" ? row.created_at : row.updated_at);
      return Number.isNaN(time) ? null : -time;
    }
  }
}

function compareKeys(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return text.compare(String(a), String(b));
}

/** Sorts a copy of the rows by the column, blanks last, ties by name then id. */
export function sortSuppliers<T extends SupplierSortRow>(rows: readonly T[], sort: SupplierSort, dir: SortDirection): T[] {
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
    const byName = text.compare(a.name, b.name);
    if (byName !== 0) return byName;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
