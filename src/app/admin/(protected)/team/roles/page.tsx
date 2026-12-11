import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { ADMIN_SECTIONS, LEVEL_LABELS, SECTION_LABELS } from "@/lib/admin/access";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { loadRoles } from "@/lib/admin/team-load";
import { TeamTabs } from "../TeamTabs";

export const metadata: Metadata = { title: "Roles" };
export const dynamic = "force-dynamic";

/** Admin > Team > Roles: named sets of section levels to give team members. */
export default async function RolesPage() {
  const { supabase } = await requireSuperAdmin();
  const [roles, members] = await Promise.all([loadRoles(supabase), supabase.from("admins").select("role_id").eq("is_super", false)]);
  if (members.error) throw new Error(`Could not load the team: ${members.error.message}`);
  const count = new Map<string, number>();
  for (const row of (members.data ?? []) as { role_id: string | null }[]) {
    if (row.role_id) count.set(row.role_id, (count.get(row.role_id) ?? 0) + 1);
  }

  return (
    <>
      <PageHeader
        title="Roles"
        intro="A role says which sections a team member can open, and whether they can only view or also edit."
        action={
          <Link href="/admin/team/roles/new" className="btn btn-primary">
            Add role
          </Link>
        }
      />
      <TeamTabs current="roles" />

      {roles.length === 0 ? (
        <p className="mt-6 max-w-2xl rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          No roles yet. Add one, for example “UAE sales” with Buyers, People, Quote maker and Inbox.
        </p>
      ) : (
        <ul className="mt-6 max-w-3xl space-y-3">
          {roles.map((role) => {
            const given = ADMIN_SECTIONS.filter((section) => role.levels[section]);
            const people = count.get(role.id) ?? 0;
            return (
              <li key={role.id} className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="font-semibold">
                  <Link href={`/admin/team/roles/${role.id}`} className="text-navy underline underline-offset-4">
                    {role.name}
                  </Link>
                  <span className="ml-2 text-sm font-normal text-slate-600">
                    {people} {people === 1 ? "person" : "people"}
                  </span>
                </p>
                {role.description ? <p className="text-sm text-slate-600">{role.description}</p> : null}
                <p className="mt-1 text-sm text-slate-700 [overflow-wrap:anywhere]">
                  {given.length
                    ? given.map((section) => `${SECTION_LABELS[section]} (${LEVEL_LABELS[role.levels[section]!].toLowerCase()})`).join(", ")
                    : "No sections yet"}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
