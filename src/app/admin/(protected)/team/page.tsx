import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { TEAM_MEMBER_COLUMNS, countriesText, type TeamMemberRow } from "@/lib/admin/team";
import { formatDateTimeIst } from "@/lib/format";
import { TeamTabs } from "./TeamTabs";

export const metadata: Metadata = { title: "Team members" };
export const dynamic = "force-dynamic";

/** Admin > Team members: who can sign in to the admin panel, their role and countries. Super admins only. */
export default async function TeamPage() {
  const { supabase } = await requireSuperAdmin();
  const [members, roles, lastSignIns] = await Promise.all([
    supabase.from("admins").select(TEAM_MEMBER_COLUMNS).order("is_super", { ascending: false }).order("name"),
    supabase.from("admin_roles").select("id, name"),
    supabase.from("admin_login_log").select("user_id, at").eq("event", "code_ok").order("at", { ascending: false }).limit(500),
  ]);
  if (members.error) throw new Error(`Could not load the team: ${members.error.message}`);
  if (roles.error) throw new Error(`Could not load the roles: ${roles.error.message}`);
  if (lastSignIns.error) throw new Error(`Could not load the sign-in log: ${lastSignIns.error.message}`);
  const roleName = new Map(((roles.data ?? []) as { id: string; name: string }[]).map((role) => [role.id, role.name]));
  const lastSeen = new Map<string, string>();
  for (const row of (lastSignIns.data ?? []) as { user_id: string | null; at: string }[]) {
    if (row.user_id && !lastSeen.has(row.user_id)) lastSeen.set(row.user_id, row.at);
  }
  const list = (members.data ?? []) as TeamMemberRow[];

  return (
    <>
      <PageHeader
        title="Team"
        intro="Who can sign in to the admin panel. A person's codes come to your email with their name, so you decide when they get in, unless you give them their own code email."
        action={
          <Link href="/admin/team/new" className="btn btn-primary">
            Add team member
          </Link>
        }
      />
      <TeamTabs current="members" />

      <ul className="mt-6 max-w-3xl row-list" data-testid="team-list">
        {list.map((member) => (
          <li key={member.user_id} className="px-3 py-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="font-semibold text-ink">
                  {member.is_super ? (
                    <>{member.name || member.email}</>
                  ) : (
                    <Link href={`/admin/team/${member.user_id}`} className="text-navy underline underline-offset-4">
                      {member.name || member.email}
                    </Link>
                  )}
                  {member.is_super ? (
                    <span className="ml-2 rounded bg-navy px-1.5 py-0.5 text-xs font-semibold text-white">Super admin</span>
                  ) : null}
                  {!member.active ? <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-800">Turned off</span> : null}
                </p>
                <p className="text-sm text-mute">{member.email}</p>
                <p className="mt-1 text-sm text-ink">
                  {member.is_super
                    ? "Everything, all countries"
                    : `${member.role_id ? (roleName.get(member.role_id) ?? "Role removed") : "No role"} · ${countriesText(member.countries)}`}
                </p>
                {member.is_super ? null : (
                  <p className="text-sm text-mute">{member.code_email ? `Codes go to ${member.code_email}` : "Codes come to you"}</p>
                )}
              </div>
              <p className="text-sm text-mute">
                {lastSeen.has(member.user_id) ? `Last sign-in ${formatDateTimeIst(lastSeen.get(member.user_id)!)}` : "No sign-in yet"}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
