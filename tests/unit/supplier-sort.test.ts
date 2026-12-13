import { describe, expect, it } from "vitest";
import { applySupplierFilters, parseSupplierFilters, supplierSchema, suppliersHref } from "@/lib/admin/suppliers";
import { sortSuppliers, supplierHeadingSort, supplierSortLabel, type SupplierSortRow } from "@/lib/admin/supplier-sort";
import { supplierFilterSummary } from "@/lib/admin/list-export";

// Admin > Suppliers: Sort menu, sortable headings and the Priority filter.

function row(id: string, name: string, priority: string | null, created: string, extra: Partial<SupplierSortRow> = {}): SupplierSortRow {
  return { id, name, country: "China", priority, created_at: created, updated_at: created, ...extra };
}

const rows = [
  row("1", "Beta", "low", "2026-12-01T00:00:00Z", { country: "India", updated_at: "2026-12-10T00:00:00Z" }),
  row("2", "alpha", null, "2026-12-03T00:00:00Z"),
  row("3", "Gamma", "high", "2026-12-02T00:00:00Z"),
  row("4", "Delta", "medium", "2026-11-30T00:00:00Z", { country: "" }),
  row("5", "Epsilon", "high", "2026-11-29T00:00:00Z"),
];
const names = (list: SupplierSortRow[]) => list.map((r) => r.name);

describe("sortSuppliers", () => {
  it("sorts by name either way, ignoring case", () => {
    expect(names(sortSuppliers(rows, "name", "asc"))).toEqual(["alpha", "Beta", "Delta", "Epsilon", "Gamma"]);
    expect(names(sortSuppliers(rows, "name", "desc"))).toEqual(["Gamma", "Epsilon", "Delta", "Beta", "alpha"]);
  });

  it("puts high priority first (or last), no priority last both ways, ties by name", () => {
    expect(names(sortSuppliers(rows, "priority", "asc"))).toEqual(["Epsilon", "Gamma", "Delta", "Beta", "alpha"]);
    expect(names(sortSuppliers(rows, "priority", "desc"))).toEqual(["Beta", "Delta", "Epsilon", "Gamma", "alpha"]);
  });

  it("sorts by country with blanks last", () => {
    expect(names(sortSuppliers(rows, "country", "asc"))).toEqual(["alpha", "Epsilon", "Gamma", "Beta", "Delta"]);
  });

  it("sorts by date added and updated, newest first", () => {
    expect(names(sortSuppliers(rows, "added", "asc"))).toEqual(["alpha", "Gamma", "Beta", "Delta", "Epsilon"]);
    expect(names(sortSuppliers(rows, "added", "desc"))).toEqual(["Epsilon", "Delta", "Beta", "Gamma", "alpha"]);
    expect(sortSuppliers(rows, "updated", "asc")[0].name).toBe("Beta");
  });

  it("does not change the rows it was given", () => {
    const copy = [...rows];
    sortSuppliers(rows, "priority", "asc");
    expect(rows).toEqual(copy);
  });
});

describe("supplier sort in the address", () => {
  it("reads sort, direction and priority, with safe fallbacks", () => {
    const filters = parseSupplierFilters({ sort: "priority", dir: "desc", priority: "high" });
    expect([filters.sort, filters.dir, filters.priority]).toEqual(["priority", "desc", "high"]);
    const bad = parseSupplierFilters({ sort: "drop table", dir: "up", priority: "urgent" });
    expect([bad.sort, bad.dir, bad.priority]).toEqual(["name", "asc", ""]);
    expect(parseSupplierFilters({ priority: "none" }).priority).toBe("none");
  });

  it("writes only what differs from name A to Z", () => {
    expect(suppliersHref({ sort: "name", dir: "asc" })).toBe("/admin/suppliers");
    expect(suppliersHref({ sort: "priority", dir: "asc", priority: "none", country: "China" })).toBe("/admin/suppliers?country=China&priority=none&sort=priority");
    expect(suppliersHref({ sort: "name", dir: "desc", page: 2 })).toBe("/admin/suppliers?dir=desc&page=2");
  });

  it("flips a heading that is already sorted", () => {
    expect(supplierHeadingSort({ sort: "name", dir: "asc" }, "name")).toEqual({ sort: "name", dir: "desc" });
    expect(supplierHeadingSort({ sort: "name", dir: "desc" }, "priority")).toEqual({ sort: "priority", dir: "asc" });
    expect(supplierSortLabel("priority", "asc")).toBe("Priority, high first");
  });

  it("filters by priority", () => {
    const calls: string[] = [];
    const query = {
      eq(column: string, value: unknown) { calls.push(`eq ${column} ${String(value)}`); return query; },
      is(column: string, value: unknown) { calls.push(`is ${column} ${String(value)}`); return query; },
      neq() { return query; }, or() { return query; }, ilike() { return query; },
    };
    applySupplierFilters(query, parseSupplierFilters({ priority: "medium" }));
    applySupplierFilters(query, parseSupplierFilters({ priority: "none" }));
    expect(calls).toEqual(["eq priority medium", "is priority null"]);
  });

  it("names the sort and priority in the download's filter line", () => {
    expect(supplierFilterSummary(parseSupplierFilters({ priority: "high", sort: "added" }))).toBe("Priority: High · Sorted by Newest added first");
    expect(supplierFilterSummary(parseSupplierFilters({}))).toBe("");
  });
});

describe("supplier form priority", () => {
  it("saves a priority, or none when left blank, and refuses anything else", () => {
    expect(supplierSchema.parse({ name: "Maker", priority: "high" }).priority).toBe("high");
    expect(supplierSchema.parse({ name: "Maker", priority: "" }).priority).toBeNull();
    expect(supplierSchema.parse({ name: "Maker" }).priority).toBeNull();
    expect(supplierSchema.safeParse({ name: "Maker", priority: "urgent" }).success).toBe(false);
  });
});
