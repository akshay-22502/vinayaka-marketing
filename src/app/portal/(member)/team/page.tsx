import type { Metadata } from "next";
import { InviteColleagueForm } from "@/components/portal/InviteColleagueForm";
import { PORTAL_MEMBER_STATUS_LABELS, PORTAL_ROLES, PORTAL_ROLE_HINTS, PORTAL_ROLE_LABELS, portalCan, type PortalMemberStatus, type PortalRole } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";
import { changeColleagueRole, removeColleague } from "./actions";

export const metadata: Metadata = { title: "Team" };

type MemberRow = { id: string; user_id: string | null; email: string; name: string; role: PortalRole; status: PortalMemberStatus };

const NOTES: Record<string, string> = { role: "Role changed.", removed: "Access removed." };
const smallButton =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-navy hover:bg-slate-50";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Who at the company can use the portal, and (for an Owner) adding and changing them. */
export default async function PortalTeamPage({ searchParams }: Props) {
  const { current, supabase, userId } = await requirePortal();
  const canManage = portalCan(current.role, "manage_team");
  // Row level security returns the live members of the member's own companies.
  const { data, error } = await supabase.from("portal_members").select("id, user_id, email, name, role, status").eq("buyer_id", current.buyer_id).order("invited_at");
  if (error) throw new Error(`Could not load the team: ${error.message}`);
  const members = (data ?? []) as MemberRow[];
  const saved = (await searchParams).saved;
  const note = typeof saved === "string" ? NOTES[saved] : undefined;

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Team</h1>
      <p className="mt-1 text-slate-600">People at {current.company} who can sign in to this portal.</p>
      {note ? (
        <p role="status" className="mt-4 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {note}
        </p>
      ) : null}

      <ul className="mt-6 divide-y divide-slate-200 border-y border-slate-200 bg-white">
        {members.map((member) => {
          const self = member.user_id === userId;
          return (
            <li key={member.id} className="px-1 py-4">
              <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
                {member.name || member.email}
                {self ? <span className="ml-2 text-sm font-normal text-slate-600">(you)</span> : null}
              </p>
              {member.name ? <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">{member.email}</p> : null}
              <p className="mt-1 text-sm text-slate-600">
                {PORTAL_ROLE_LABELS[member.role]} · {PORTAL_MEMBER_STATUS_LABELS[member.status]}
              </p>
              {canManage && !self ? (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <form action={changeColleagueRole} className="flex items-end gap-2">
                    <input type="hidden" name="id" value={member.id} />
                    <label>
                      <span className="sr-only">Role for {member.email}</span>
                      <select name="role" defaultValue={member.role} className="block min-h-11 rounded-md border border-slate-300 bg-white px-2 text-sm">
                        {PORTAL_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {PORTAL_ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="submit" className={smallButton}>
                      Change role
                    </button>
                  </form>
                  <form action={removeColleague}>
                    <input type="hidden" name="id" value={member.id} />
                    <button type="submit" className={`${smallButton} text-red-700`} aria-label={`Remove ${member.email}`}>
                      Remove
                    </button>
                  </form>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="roles-heading" className="mt-8">
        <h2 id="roles-heading" className="text-lg font-semibold text-navy">
          What each role can do
        </h2>
        <dl className="mt-3 space-y-2">
          {PORTAL_ROLES.map((role) => (
            <div key={role}>
              <dt className="inline font-semibold text-slate-900">{PORTAL_ROLE_LABELS[role]}: </dt>
              <dd className="inline text-slate-700">{PORTAL_ROLE_HINTS[role]}</dd>
            </div>
          ))}
        </dl>
      </section>

      {canManage ? (
        <section aria-labelledby="add-heading" className="mt-10">
          <h2 id="add-heading" className="text-lg font-semibold text-navy">
            Add a colleague
          </h2>
          <p className="mt-1 text-sm text-slate-600">They get an email with the sign-in link. They sign in with a code sent to that email.</p>
          <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
            <InviteColleagueForm />
          </div>
        </section>
      ) : (
        <p className="mt-8 text-sm text-slate-600">Only an Owner of your company can add or remove people.</p>
      )}
    </div>
  );
}
