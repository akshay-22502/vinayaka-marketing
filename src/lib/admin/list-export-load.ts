import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyBuyerFilters, loadBuyerFilterIds } from "./buyer-list-query";
import type { BuyerFilters } from "./buyers";
import { sortBuyers } from "./buyer-sort";
import {
  BUYER_EXPORT_COLUMNS,
  SUPPLIER_EXPORT_COLUMNS,
  buyerExportTable,
  supplierExportTable,
  type BuyerExportRow,
  type ExportPerson,
  type ExportTable,
  type SupplierExportRow,
} from "./list-export";
import { sortSuppliers } from "./supplier-sort";
import { applySupplierFilters, type SupplierFilters } from "./suppliers";

// Loads every row of Admin > Buyers or Admin > Suppliers that matches the list's filters (all
// pages, not just the one on screen), with the people at each company, for the Excel/PDF export.

/** Supabase returns at most 1000 rows a request, so longer lists are read in pages. */
const PAGE = 1000;
/** A safety stop: no list here is anywhere near this long. */
const MAX_ROWS = 20_000;

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

async function readAll<T>(what: string, page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const result = await page(from, from + PAGE - 1);
    if (result.error) throw new Error(`Could not load ${what}: ${result.error.message}`);
    const rows = result.data ?? [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

type PersonRow = ExportPerson & { buyer_id: string | null; supplier_id: string | null };

/** The people at buyers or at suppliers, by company id. Read whole (it is a short table) so no long id list goes in the address. */
async function peopleBy(supabase: SupabaseClient, side: "buyer_id" | "supplier_id"): Promise<Map<string, ExportPerson[]>> {
  const rows = await readAll<PersonRow>("the contact people", (from, to) =>
    supabase.from("people").select("buyer_id, supplier_id, title, name, position, phone, mobile, email, is_primary").not(side, "is", null).order("name").order("id").range(from, to),
  );
  const map = new Map<string, ExportPerson[]>();
  for (const row of rows) {
    const id = row[side];
    if (!id) continue;
    map.set(id, [...(map.get(id) ?? []), row]);
  }
  return map;
}

export async function loadBuyerExport(supabase: SupabaseClient, filters: BuyerFilters): Promise<ExportTable> {
  const ids = await loadBuyerFilterIds(supabase, filters);
  const read = await readAll<BuyerExportRow>("buyers", (from, to) =>
    applyBuyerFilters(supabase.from("wholesale_buyers").select(BUYER_EXPORT_COLUMNS).order("company", { ascending: filters.dir !== "desc" || filters.sort !== "company" }).order("id").range(from, to), filters, ids) as unknown as PromiseLike<PageResult<BuyerExportRow>>,
  );
  // In the list's own order: Company comes sorted from the database, any other column is sorted here.
  const rows = filters.sort === "company" ? read : sortBuyers(read, filters.sort, filters.dir);
  const people = await peopleBy(supabase, "buyer_id");
  let campaignName: string | null = null;
  if (filters.campaign && filters.campaign !== "none" && filters.campaign !== "any") {
    const campaign = await supabase.from("email_campaigns").select("name").eq("id", filters.campaign).maybeSingle();
    campaignName = (campaign.data?.name as string | undefined) ?? null;
  }
  let typeName: string | null = null;
  if (filters.type && filters.type !== "none") {
    const type = await supabase.from("buyer_types").select("name").eq("id", filters.type).maybeSingle();
    typeName = (type.data?.name as string | undefined) ?? null;
  }
  return buyerExportTable(rows, people, filters, campaignName, typeName);
}

export async function loadSupplierExport(supabase: SupabaseClient, filters: SupplierFilters): Promise<ExportTable> {
  const read = await readAll<SupplierExportRow>("suppliers", (from, to) =>
    applySupplierFilters(supabase.from("suppliers").select(SUPPLIER_EXPORT_COLUMNS).order("id").range(from, to), filters) as unknown as PromiseLike<PageResult<SupplierExportRow>>,
  );
  // In the list's own order (see supplier-sort.ts).
  const rows = sortSuppliers(read, filters.sort, filters.dir);
  const people = await peopleBy(supabase, "supplier_id");
  return supplierExportTable(rows, people, filters);
}
