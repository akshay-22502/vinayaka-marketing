"use client";

import { inviteColleague } from "@/app/portal/(member)/team/actions";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PORTAL_ROLES, PORTAL_ROLE_HINTS, PORTAL_ROLE_LABELS } from "@/lib/portal/roles";

const ROLE_OPTIONS = PORTAL_ROLES.map((role) => ({ value: role, label: `${PORTAL_ROLE_LABELS[role]}: ${PORTAL_ROLE_HINTS[role]}` }));

/** The Owner's form to add a colleague to the portal. */
export function InviteColleagueForm() {
  return (
    <EntityForm action={inviteColleague} listHref="/portal/team" submitLabel="Add and send invite">
      <div className="space-y-6">
        <Field label="Email" name="email" type="email" inputMode="email" maxLength={254} required />
        <Field label="Their name" name="name" maxLength={200} hint="Optional. Used in the invite email." />
        <Field label="Role" name="role" type="select" options={ROLE_OPTIONS} defaultValue="buyer" />
      </div>
    </EntityForm>
  );
}
