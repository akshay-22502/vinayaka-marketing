"use client";

import { useState } from "react";
import { saveCompanyDetails, saveDeliveryLocation } from "@/app/portal/(member)/company/actions";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import type { CompanyDetails, DeliveryLocationRow, LocationKind } from "@/lib/portal/company";

/** The Owner's form for the company details. */
export function CompanyDetailsForm({ details, taxLabel }: { details: CompanyDetails; taxLabel: string }) {
  return (
    <EntityForm action={saveCompanyDetails} listHref="/portal/company" submitLabel="Save company details">
      <div className="space-y-6">
        <Field label="Registered name" name="legal_name" defaultValue={details.legal_name} maxLength={300} hint="As on your tax registration, for quotations and invoices." />
        <Field label={taxLabel} name="tax_id" defaultValue={details.tax_id} maxLength={60} />
        <Field label="Billing address" name="billing_address" type="textarea" rows={3} defaultValue={details.billing_address} maxLength={1000} />
        <Field label="Phone" name="phone" type="tel" inputMode="tel" defaultValue={details.phone} maxLength={60} />
        <Field label="Website" name="website" defaultValue={details.website} maxLength={300} />
      </div>
    </EntityForm>
  );
}

type PortOption = { value: string; label: string };

/** Add or change a delivery location: a port from the list, or a site address. */
export function DeliveryLocationForm({ location, ports }: { location: DeliveryLocationRow | null; ports: PortOption[] }) {
  const [kind, setKind] = useState<LocationKind>(location?.kind ?? "port");
  return (
    <EntityForm action={saveDeliveryLocation} id={location?.id} listHref="/portal/company" submitLabel={location ? "Save location" : "Add location"}>
      <div className="space-y-6">
        <fieldset>
          <legend className="text-sm font-semibold text-slate-800">Type</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {(
              [
                ["port", "A sea port"],
                ["site", "A site or warehouse address"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex min-h-11 items-center gap-2 text-base text-slate-900">
                <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="h-5 w-5" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {kind === "port" ? (
          <Field
            label="Port"
            name="port_id"
            type="select"
            options={[{ value: "", label: "Choose a port" }, ...ports]}
            defaultValue={location?.port_id ?? ""}
            hint="Not in the list? Choose the nearest one and tell us in the notes."
          />
        ) : (
          <>
            <Field label="Site name" name="name" defaultValue={location?.name ?? ""} maxLength={200} hint="For example: NH-48 package 3 site, or Main warehouse." />
            <Field label="Address" name="address" type="textarea" rows={3} defaultValue={location?.address ?? ""} maxLength={1000} />
            <Field label="City" name="city" defaultValue={location?.city ?? ""} maxLength={120} />
            <Field label="Country" name="country" defaultValue={location?.country ?? ""} maxLength={120} />
          </>
        )}
        <Field label="Contact at delivery" name="contact_name" defaultValue={location?.contact_name ?? ""} maxLength={200} hint="Optional. Who receives the goods." />
        <Field label="Contact phone" name="contact_phone" type="tel" inputMode="tel" defaultValue={location?.contact_phone ?? ""} maxLength={60} />
        <Field label="Notes" name="notes" type="textarea" rows={3} defaultValue={location?.notes ?? ""} maxLength={1000} hint="Optional. For example: unloading hours, clearing agent." />
        <label className="flex min-h-11 items-center gap-2 text-base text-slate-900">
          <input type="checkbox" name="is_default" defaultChecked={location?.is_default ?? false} className="h-5 w-5" />
          Use this location by default in our quotations
        </label>
      </div>
    </EntityForm>
  );
}
