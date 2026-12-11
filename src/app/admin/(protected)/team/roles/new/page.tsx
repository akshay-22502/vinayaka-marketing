import type { Metadata } from "next";
import { EntityForm } from "@/components/admin/EntityForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { saveRole } from "../../actions";
import { RoleFields } from "../RoleFields";

export const metadata: Metadata = { title: "Add role" };

export default async function NewRolePage() {
  await requireSuperAdmin();
  return (
    <>
      <PageHeader title="Add role" intro="Choose a level for each section. Hidden sections are left out of the menu and refused by the database." />
      <div className="mt-6 max-w-2xl">
        <EntityForm action={saveRole} listHref="/admin/team/roles" submitLabel="Add role">
          <RoleFields role={null} levels={{}} />
        </EntityForm>
      </div>
    </>
  );
}
