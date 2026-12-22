import { Field } from "@/components/admin/Field";
import { CountriesField } from "@/components/admin/team/CountriesField";
import { SectionLevelsField } from "@/components/admin/team/SectionLevelsField";
import type { Levels } from "@/lib/admin/team-load";
import { PASSWORD_HINT, type RoleRow, type TeamMemberRow } from "@/lib/admin/team";

/** The fields of a team member: name, (email and password when new), code email, role, countries, own levels. */
export function MemberFields({
  member,
  roles,
  ownLevels,
}: {
  member: TeamMemberRow | null;
  roles: (RoleRow & { levels: Levels })[];
  ownLevels: Levels;
}) {
  const roleLevels = roles.find((role) => role.id === member?.role_id)?.levels ?? {};
  return (
    <div className="space-y-6">
      <Field label="Name" name="name" required maxLength={100} defaultValue={member?.name} hint="Shown in the sign-in code email, for example Ravi (UAE sales)." />
      {member ? null : (
        <>
          <Field label="Email" name="email" type="email" required maxLength={200} hint="They sign in with this email. It must not already have an account." />
          <Field label="Password" name="password" required maxLength={72} hint={PASSWORD_HINT} />
        </>
      )}
      <Field
        label="Codes go to"
        name="code_email"
        type="email"
        maxLength={200}
        defaultValue={member?.code_email ?? ""}
        hint="The email that gets their sign-in code and the codes for exports and lists. Leave blank to get their codes yourself and pass them on."
      />
      <Field
        label="Role"
        name="role_id"
        type="select"
        defaultValue={member?.role_id ?? ""}
        options={[{ value: "", label: "No role (only the levels below)" }, ...roles.map((role) => ({ value: role.id, label: role.name }))]}
        hint={roles.length ? "The role gives the sections. Below you can change single sections for this person." : "No roles yet. Add one in Roles, or set the levels below."}
      />
      <CountriesField countries={member ? member.countries : []} />
      <SectionLevelsField levels={ownLevels} roleLevels={roleLevels} />
    </div>
  );
}
