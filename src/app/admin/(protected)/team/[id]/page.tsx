import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { ActiveToggle } from "@/components/admin/team/ActiveToggle";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { PASSWORD_HINT, TEAM_MEMBER_COLUMNS, type LevelRow, type TeamMemberRow } from "@/lib/admin/team";
import { loadRoles, toLevels } from "@/lib/admin/team-load";
import { LOGIN_EVENT_LABELS, type LoginEvent } from "@/lib/admin/login-log";
import { formatDateTimeIst } from "@/lib/format";
import { deleteMember, saveMember, setMemberActive, setMemberPassword } from "../actions";
import { MemberFields } from "../MemberFields";

export const metadata: Metadata = { title: "Team member" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Admin > Team > one person: role, countries, section levels, access on/off, password, recent sign-ins. */
export default async function MemberPage({ params, searchParams }: Props) {
  const { supabase } = await requireSuperAdmin();
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const justAdded = (await searchParams).saved !== undefined;

  const [member, own, roles, log] = await Promise.all([
    supabase.from("admins").select(TEAM_MEMBER_COLUMNS).eq("user_id", id).maybeSingle(),
    supabase.from("admin_user_sections").select("section, level").eq("user_id", id),
    loadRoles(supabase),
    supabase.from("admin_login_log").select("event, ip, device, at").eq("user_id", id).order("at", { ascending: false }).limit(10),
  ]);
  if (member.error) throw new Error(`Could not load the team member: ${member.error.message}`);
  if (own.error) throw new Error(`Could not load their sections: ${own.error.message}`);
  if (log.error) throw new Error(`Could not load the sign-in log: ${log.error.message}`);
  const row = member.data as TeamMemberRow | null;
  if (!row || row.is_super) notFound();
  const ownLevels = toLevels((own.data ?? []) as LevelRow[]);
  const entries = (log.data ?? []) as { event: LoginEvent; ip: string; device: string; at: string }[];
  const title = row.name || row.email;

  return (
    <>
      <Link href="/admin/team" className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to Team
      </Link>
      <PageHeader title={title} intro={row.email} />
      {justAdded ? (
        <p role="status" className="mt-4 max-w-2xl rounded-md border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
          Added. Give them the admin link (terratechbharat.com/admin), their email and the password. When they sign in, their code comes to your
          email.
        </p>
      ) : null}
      {!row.active ? (
        <p role="status" className="mt-4 max-w-2xl rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          Access is turned off: they cannot sign in.
        </p>
      ) : null}

      <div className="mt-6 max-w-2xl">
        <EntityForm key={`${row.role_id}-${row.countries?.join(",")}`} action={saveMember} id={row.user_id} listHref="/admin/team">
          <MemberFields member={row} roles={roles} ownLevels={ownLevels} />
        </EntityForm>
      </div>

      <section aria-labelledby="access-heading" className="mt-10 max-w-2xl rounded-lg border border-slate-200 bg-white p-4">
        <h2 id="access-heading" className="font-semibold text-slate-900">
          Access
        </h2>
        <p className="mt-1 text-sm text-slate-600">Turning access off signs them out at once. Their data and log stay.</p>
        <div className="mt-3">
          <ActiveToggle id={row.user_id} active={row.active} action={setMemberActive} />
        </div>
      </section>

      <section aria-labelledby="password-heading" className="mt-6 max-w-2xl rounded-lg border border-slate-200 bg-white p-4">
        <h2 id="password-heading" className="font-semibold text-slate-900">
          New password
        </h2>
        <div className="mt-3">
          <EntityForm action={setMemberPassword} id={row.user_id} listHref={`/admin/team/${row.user_id}`} submitLabel="Set password">
            <Field label="New password" name="password" required maxLength={72} hint={PASSWORD_HINT} />
          </EntityForm>
        </div>
      </section>

      <section aria-labelledby="log-heading" className="mt-6 max-w-2xl">
        <h2 id="log-heading" className="font-semibold text-slate-900">
          Recent sign-ins
        </h2>
        {entries.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Nothing yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {entries.map((entry) => (
              <li key={`${entry.at}-${entry.event}`} className="px-4 py-2 text-sm">
                <span className="font-medium text-slate-900">{LOGIN_EVENT_LABELS[entry.event] ?? entry.event}</span>
                <span className="text-slate-600">
                  {" "}
                  · {formatDateTimeIst(entry.at)}
                  {entry.device ? ` · ${entry.device}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/admin/team/log?person=${row.user_id}`} className="mt-2 inline-block text-sm font-semibold text-navy underline underline-offset-4">
          Full sign-in log
        </Link>
      </section>

      <section className="mt-10 max-w-2xl border-t border-slate-200 pt-6">
        <DeleteButton id={row.user_id} name={title} noun="team member" action={deleteMember} listHref="/admin/team" />
      </section>
    </>
  );
}
