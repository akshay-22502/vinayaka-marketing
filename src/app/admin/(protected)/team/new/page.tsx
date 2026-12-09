import type { Metadata } from "next";
import { EntityForm } from "@/components/admin/EntityForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { loadRoles } from "@/lib/admin/team-load";
import { createMember } from "../actions";
import { MemberFields } from "../MemberFields";

export const metadata: Metadata = { title: "Add team member" };

/** Admin > Team > Add: a sign-in account with a role, countries and section levels. */
export default async function NewMemberPage() {
  const { supabase } = await requireSuperAdmin();
  const roles = await loadRoles(supabase);
  return (
    <>
      <PageHeader
        title="Add team member"
        intro="They sign in with this email and password. Their sign-in code comes to your email with their name, and you pass it on."
      />
      <div className="mt-6 max-w-2xl">
        <EntityForm action={createMember} listHref="/admin/team" submitLabel="Add team member">
          <MemberFields member={null} roles={roles} ownLevels={{}} />
        </EntityForm>
      </div>
    </>
  );
}
