import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { loadRoles } from "@/lib/admin/team-load";
import { deleteRole, saveRole } from "../../actions";
import { RoleFields } from "../RoleFields";

export const metadata: Metadata = { title: "Role" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function RolePage({ params }: Props) {
  const { supabase } = await requireSuperAdmin();
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const [roles, members] = await Promise.all([
    loadRoles(supabase),
    supabase.from("admins").select("user_id, name, email").eq("role_id", id).order("name"),
  ]);
  if (members.error) throw new Error(`Could not load the team: ${members.error.message}`);
  const role = roles.find((entry) => entry.id === id);
  if (!role) notFound();
  const people = (members.data ?? []) as { user_id: string; name: string; email: string }[];

  return (
    <>
      <Link href="/admin/team/roles" className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to Roles
      </Link>
      <PageHeader
        title={role.name}
        intro={people.length ? `Changes apply at once to: ${people.map((person) => person.name || person.email).join(", ")}.` : "Nobody has this role yet."}
      />
      <div className="mt-6 max-w-2xl">
        <EntityForm key={JSON.stringify(role.levels)} action={saveRole} id={role.id} listHref="/admin/team/roles">
          <RoleFields role={role} levels={role.levels} />
        </EntityForm>
      </div>
      <section className="mt-10 max-w-2xl border-t border-slate-200 pt-6">
        <DeleteButton id={role.id} name={role.name} noun="role" action={deleteRole} listHref="/admin/team/roles" />
      </section>
    </>
  );
}
