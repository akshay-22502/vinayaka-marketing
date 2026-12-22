"use client";

import { addSupplierProduct } from "@/app/admin/(protected)/suppliers/portal-actions";
import { EntityForm } from "./EntityForm";
import { Field } from "./Field";

/** "Add a product" on a supplier's page. `items` values are "<product id>" or "<product id>:<grade id>". */
export function AddSupplierProductForm({ supplierId, items }: { supplierId: string; items: { value: string; label: string }[] }) {
  return (
    <EntityForm action={addSupplierProduct} listHref={`/admin/suppliers/${supplierId}`} submitLabel="Add product">
      <input type="hidden" name="supplier_id" value={supplierId} />
      <div className="form-fields">
        <Field
          label="Product"
          name="item"
          type="select"
          options={[{ value: "", label: "Choose a product" }, ...items]}
          defaultValue=""
          hint="A product with a grade gets its own price. Pick the product alone when one price covers all grades."
        />
        <Field label="Note for the supplier" name="notes" type="textarea" rows={2} maxLength={500} hint="Optional. Shown to the supplier, for example roll size or the spec we need." />
      </div>
    </EntityForm>
  );
}
