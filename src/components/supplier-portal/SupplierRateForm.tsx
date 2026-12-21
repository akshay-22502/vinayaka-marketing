"use client";

import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import type { ActionResult } from "@/lib/admin/action-result";
import { PRICE_CURRENCIES, PRICE_UNITS, PRICE_UNIT_LABELS } from "@/lib/admin/prices";
import { INCOTERMS } from "@/lib/admin/purchases";
import type { SupplierRateRow } from "@/lib/supplier-portal/rates";

const CURRENCY_OPTIONS = PRICE_CURRENCIES.map((value) => ({ value, label: value }));
const UNIT_OPTIONS = PRICE_UNITS.map((value) => ({ value, label: `per ${PRICE_UNIT_LABELS[value]}` }));
const INCOTERM_OPTIONS = [{ value: "", label: "Not set" }, ...INCOTERMS.map((value) => ({ value, label: value }))];

/**
 * "Update price" for one product. Starts from the current price's terms, so a supplier usually only
 * changes the number. Each save adds a new price; the old one stays in the history.
 */
export function SupplierRateForm({
  action,
  supplierProductId,
  latest,
  listHref,
}: {
  action: (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;
  supplierProductId: string;
  latest: SupplierRateRow | null;
  listHref: string;
}) {
  return (
    <EntityForm action={action} listHref={listHref} submitLabel={latest ? "Save new price" : "Save price"}>
      <input type="hidden" name="supplier_product_id" value={supplierProductId} />
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-3">
        <Field label="Price" name="price" inputMode="decimal" required maxLength={20} defaultValue={latest ? String(Number(latest.price)) : ""} />
        <Field label="Currency" name="currency" type="select" options={CURRENCY_OPTIONS} defaultValue={latest?.currency ?? "USD"} />
        <Field label="Unit" name="unit" type="select" options={UNIT_OPTIONS} defaultValue={latest?.unit ?? "sqm"} />
        <Field label="Delivery terms" name="incoterm" type="select" options={INCOTERM_OPTIONS} defaultValue={latest?.incoterm ?? "FOB"} />
        <div className="sm:col-span-2">
          <Field label="Port or place" name="place" maxLength={120} defaultValue={latest?.place ?? ""} hint="For example Qingdao, or your factory city." />
        </div>
        <Field label="Minimum order" name="min_order" maxLength={120} defaultValue={latest?.min_order ?? ""} hint="Optional. For example 1 x 40ft." />
        <Field label="Lead time" name="lead_time" maxLength={120} defaultValue={latest?.lead_time ?? ""} hint="Optional. For example 15 days." />
        <div className="sm:col-span-3">
          <Field label="Notes" name="notes" type="textarea" rows={2} maxLength={500} defaultValue="" hint="Optional. For example roll size, valid until, packing." />
        </div>
      </div>
    </EntityForm>
  );
}
