import { describe, expect, it } from "vitest";
import { headingSort, sortBuyers, sortLabel, type BuyerSortRow } from "@/lib/admin/buyer-sort";

// Sorting Admin > Buyers by a column other than Company: by what the column shows, blanks last,
// ties by company then id.

function row(id: string, company: string, extra: Partial<BuyerSortRow> = {}): BuyerSortRow {
  return { id, company, country: "IN", buyer_types: null, priority: null, status: "not_contacted", ...extra };
}

const rows = [
  row("1", "Delta Infra", { priority: "low", country: "AE", status: "quoted", buyer_types: { name: "Trader" } }),
  row("2", "alpha Agro", { priority: "high", country: "NG", status: "contacted", buyer_types: { name: "contractor" } }),
  row("3", "Bravo Pipes", { priority: null, country: "IN", status: "onboarded" }),
  row("4", "Charlie Build", { priority: "medium", country: "KE", status: "not_contacted", buyer_types: { name: "Trader" } }),
  row("5", "Echo Mines", { priority: "high", country: "IN", status: "not_interested", buyer_types: { name: "Contractor" } }),
];

const ids = (list: BuyerSortRow[]) => list.map((item) => item.id);

describe("sortBuyers", () => {
  it("sorts priority high, medium, low, with no priority last either way", () => {
    expect(ids(sortBuyers(rows, "priority", "asc"))).toEqual(["2", "5", "4", "1", "3"]);
    expect(ids(sortBuyers(rows, "priority", "desc"))).toEqual(["1", "4", "2", "5", "3"]);
  });

  it("sorts status in the order a buyer moves", () => {
    expect(ids(sortBuyers(rows, "status", "asc"))).toEqual(["4", "2", "1", "3", "5"]);
    expect(ids(sortBuyers(rows, "status", "desc"))).toEqual(["5", "3", "1", "2", "4"]);
  });

  it("sorts country by its name, not its code", () => {
    // India, Kenya, Nigeria, United Arab Emirates
    expect(ids(sortBuyers(rows, "country", "asc"))).toEqual(["3", "5", "4", "2", "1"]);
  });

  it("sorts type by name, any case, with no type last", () => {
    expect(ids(sortBuyers(rows, "type", "asc"))).toEqual(["2", "5", "4", "1", "3"]);
    expect(ids(sortBuyers(rows, "type", "desc"))).toEqual(["4", "1", "2", "5", "3"]);
  });

  it("sorts company A to Z ignoring case, and leaves the input alone", () => {
    const copy = [...rows];
    expect(ids(sortBuyers(rows, "company", "asc"))).toEqual(["2", "3", "4", "1", "5"]);
    expect(rows).toEqual(copy);
  });
});

describe("headingSort and sortLabel", () => {
  it("sorts by a new column first way round, and flips the current one", () => {
    expect(headingSort({ sort: "company", dir: "asc" }, "priority")).toEqual({ sort: "priority", dir: "asc" });
    expect(headingSort({ sort: "priority", dir: "asc" }, "priority")).toEqual({ sort: "priority", dir: "desc" });
    expect(headingSort({ sort: "priority", dir: "desc" }, "priority")).toEqual({ sort: "priority", dir: "asc" });
    expect(sortLabel("priority", "asc")).toBe("Priority, high first");
  });
});
