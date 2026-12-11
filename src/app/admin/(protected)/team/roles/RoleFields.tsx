import { Field } from "@/components/admin/Field";
import { SectionLevelsField } from "@/components/admin/team/SectionLevelsField";
import type { RoleRow } from "@/lib/admin/team";
import type { Levels } from "@/lib/admin/team-load";

export function RoleFields({ role, levels }: { role: RoleRow | null; levels: Levels }) {
  return (
    <div className="space-y-6">
      <Field label="Role name" name="name" required maxLength={60} defaultValue={role?.name} hint="For example UAE sales, or Purchasing." />
      <Field label="What it is for" name="description" type="textarea" rows={2} maxLength={300} defaultValue={role?.description} hint="Optional." />
      <SectionLevelsField levels={levels} />
    </div>
  );
}
