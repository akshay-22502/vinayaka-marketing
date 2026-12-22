"use client";

import { giveSupplierLogin } from "@/app/admin/(protected)/suppliers/portal-actions";
import { EntityForm } from "./EntityForm";
import { Field } from "./Field";

type Person = { id: string; label: string };

/** "Give a login" on a supplier's page: pick a person (or type an email). */
export function SupplierLoginForm({ supplierId, people }: { supplierId: string; people: Person[] }) {
  const personOptions = [{ value: "", label: "Someone not in People (type the email below)" }, ...people.map((p) => ({ value: p.id, label: p.label }))];
  return (
    <EntityForm action={giveSupplierLogin} listHref={`/admin/suppliers/${supplierId}`} submitLabel="Give login and email invite">
      <input type="hidden" name="supplier_id" value={supplierId} />
      <div className="form-fields">
        {people.length > 0 ? (
          <Field label="Person" name="person" type="select" options={personOptions} defaultValue={people[0]?.id ?? ""} hint="Their email from People is used." />
        ) : null}
        <Field
          label="Email"
          name="email"
          type="email"
          inputMode="email"
          maxLength={254}
          hint={people.length > 0 ? "Only needed when the person has no email, or for someone not in People." : "The address they will sign in with."}
        />
        <Field label="Their name" name="name" maxLength={200} hint="Optional. Used in the invite email and the history." />
      </div>
    </EntityForm>
  );
}
