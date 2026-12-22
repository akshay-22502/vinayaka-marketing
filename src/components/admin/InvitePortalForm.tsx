"use client";

import { invitePortalMember } from "@/app/admin/(protected)/buyers/portal-actions";
import { PORTAL_ROLES, PORTAL_ROLE_HINTS, PORTAL_ROLE_LABELS } from "@/lib/portal/roles";
import { EntityForm } from "./EntityForm";
import { Field } from "./Field";

type Person = { id: string; label: string };

const ROLE_OPTIONS = PORTAL_ROLES.map((role) => ({ value: role, label: `${PORTAL_ROLE_LABELS[role]}: ${PORTAL_ROLE_HINTS[role]}` }));

/** "Invite to the portal" on a buyer's page: pick a person (or type an email) and a role. */
export function InvitePortalForm({ buyerId, people, hasOwner }: { buyerId: string; people: Person[]; hasOwner: boolean }) {
  const personOptions = [{ value: "", label: "Someone not in People (type the email below)" }, ...people.map((p) => ({ value: p.id, label: p.label }))];
  return (
    <EntityForm action={invitePortalMember} listHref={`/admin/buyers/${buyerId}`} submitLabel="Send invite">
      <input type="hidden" name="buyer_id" value={buyerId} />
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
        <Field label="Their name" name="name" maxLength={200} hint="Optional. Used in the invite email." />
        <Field label="Role" name="role" type="select" options={ROLE_OPTIONS} defaultValue={hasOwner ? "buyer" : "owner"} />
      </div>
    </EntityForm>
  );
}
