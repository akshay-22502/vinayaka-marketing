import { removePortalMember, resendPortalInvite, setPortalMemberRole } from "@/app/admin/(protected)/buyers/portal-actions";
import { formatDateTimeIst } from "@/lib/format";
import {
  PORTAL_MEMBER_STATUS_LABELS,
  PORTAL_ROLES,
  PORTAL_ROLE_LABELS,
  type PortalMemberStatus,
  type PortalRole,
} from "@/lib/portal/roles";
import { InvitePortalForm } from "./InvitePortalForm";

export type PortalMemberCard = {
  id: string;
  email: string;
  name: string;
  role: PortalRole;
  status: PortalMemberStatus;
  invited_at: string;
  last_sign_in_at: string | null;
};

export const PORTAL_MEMBER_COLUMNS = "id, email, name, role, status, invited_at, last_sign_in_at";

const NOTES: Record<string, { text: string; good: boolean }> = {
  role: { text: "Role changed.", good: true },
  removed: { text: "Access removed. They can no longer open the portal.", good: true },
  sent: { text: "Invite emailed again.", good: true },
  failed: { text: "That did not work. Please try again.", good: false },
  "email-failed": { text: "The invite email could not be sent. Please try again in a minute.", good: false },
  limit: { text: "Too many invites in an hour. Please wait a little and try again.", good: false },
};

const smallButton =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-navy hover:bg-slate-50";

/**
 * "Buyer portal" on a buyer's page: who at this company can sign in to /portal, with their role and
 * when they last signed in, and the invite form.
 */
export function PortalAccessSection({
  buyerId,
  members,
  people,
  note,
}: {
  buyerId: string;
  members: PortalMemberCard[];
  people: { id: string; label: string }[];
  note?: string;
}) {
  const shown = note ? NOTES[note] : undefined;
  const live = members.filter((m) => m.status !== "removed");
  return (
    <section aria-labelledby="portal-heading" className="mt-10 max-w-2xl scroll-mt-6">
      <h2 id="portal-heading" className="text-lg font-semibold text-navy">
        Buyer portal
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        People here can sign in at /portal with a code emailed to them, and see only this company&apos;s own information.
      </p>
      {shown ? (
        <p
          role="status"
          className={`mt-3 rounded-md border px-4 py-3 text-sm font-medium ${shown.good ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-800"}`}
        >
          {shown.text}
        </p>
      ) : null}

      {members.length === 0 ? (
        <p className="mt-3 text-slate-600">Nobody has portal access yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
          {members.map((member) => (
            <li key={member.id} className="py-4">
              <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{member.name || member.email}</p>
              {member.name ? <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">{member.email}</p> : null}
              <p className="mt-1 text-sm text-slate-600">
                {PORTAL_ROLE_LABELS[member.role]} · {PORTAL_MEMBER_STATUS_LABELS[member.status]}
                {member.last_sign_in_at ? ` · Last signed in ${formatDateTimeIst(member.last_sign_in_at)}` : ` · Invited ${formatDateTimeIst(member.invited_at)}`}
              </p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                {member.status !== "removed" ? (
                  <form action={setPortalMemberRole} className="flex items-end gap-2">
                    <input type="hidden" name="id" value={member.id} />
                    <label className="text-sm font-semibold text-slate-800">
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
                ) : null}
                <form action={resendPortalInvite}>
                  <input type="hidden" name="id" value={member.id} />
                  <button type="submit" className={smallButton}>
                    {member.status === "removed" ? "Give access again" : "Send invite again"}
                  </button>
                </form>
                {member.status !== "removed" ? (
                  <form action={removePortalMember}>
                    <input type="hidden" name="id" value={member.id} />
                    <button type="submit" className={`${smallButton} text-red-700`}>
                      Remove access
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-6 font-semibold text-slate-900">Invite someone</h3>
      <div className="mt-3">
        <InvitePortalForm buyerId={buyerId} people={people} hasOwner={live.some((m) => m.role === "owner")} />
      </div>
    </section>
  );
}
