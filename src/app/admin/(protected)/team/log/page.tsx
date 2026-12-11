import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { LOGIN_EVENT_LABELS, type LoginEvent } from "@/lib/admin/login-log";
import { requireSuperAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { formatDateTimeIst } from "@/lib/format";
import { TeamTabs } from "../TeamTabs";

export const metadata: Metadata = { title: "Sign-in log" };
export const dynamic = "force-dynamic";

const LIMIT = 300;
const WARN: ReadonlySet<string> = new Set(["password_wrong", "code_wrong", "code_locked", "turned_off"]);

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Entry = { id: number; user_id: string | null; name: string; email: string; event: LoginEvent; ip: string; device: string; at: string };

/** Admin > Team > Sign-in log: every sign-in step, newest first. Super admins only. */
export default async function SignInLogPage({ searchParams }: Props) {
  const { supabase } = await requireSuperAdmin();
  const raw = (await searchParams).person;
  const person = typeof raw === "string" && UUID_PATTERN.test(raw) ? raw : null;

  let query = supabase.from("admin_login_log").select("id, user_id, name, email, event, ip, device, at").order("at", { ascending: false }).limit(LIMIT);
  if (person) query = query.eq("user_id", person);
  const [log, members] = await Promise.all([query, supabase.from("admins").select("user_id, name, email").order("name")]);
  if (log.error) throw new Error(`Could not load the sign-in log: ${log.error.message}`);
  if (members.error) throw new Error(`Could not load the team: ${members.error.message}`);
  const entries = (log.data ?? []) as Entry[];
  const people = (members.data ?? []) as { user_id: string; name: string; email: string }[];

  const chip = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold";
  return (
    <>
      <PageHeader title="Sign-in log" intro="Every password, code and sign-out, with the time (India time), device and IP address. Newest first." />
      <TeamTabs current="log" />

      <nav aria-label="Person" className="mt-4 flex flex-wrap gap-2">
        <Link href="/admin/team/log" aria-current={person ? undefined : "page"} className={`${chip} ${person ? "border-slate-300 bg-white text-slate-800" : "border-navy bg-navy text-white"}`}>
          Everyone
        </Link>
        {people.map((member) => (
          <Link
            key={member.user_id}
            href={`/admin/team/log?person=${member.user_id}`}
            aria-current={person === member.user_id ? "page" : undefined}
            className={`${chip} ${person === member.user_id ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-800"}`}
          >
            {member.name || member.email}
          </Link>
        ))}
      </nav>

      {entries.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">Nothing logged yet.</p>
      ) : (
        <ul className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white" data-testid="sign-in-log">
          {entries.map((entry) => (
            <li key={entry.id} className="px-4 py-3 text-sm [overflow-wrap:anywhere]">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-semibold text-slate-900">{entry.name || entry.email || "Unknown"}</span>
                <span className="tabular-nums text-slate-600">{formatDateTimeIst(entry.at)}</span>
              </p>
              <p className={WARN.has(entry.event) ? "font-medium text-red-700" : "text-slate-800"}>{LOGIN_EVENT_LABELS[entry.event] ?? entry.event}</p>
              {entry.device || entry.ip ? <p className="text-slate-600">{[entry.device, entry.ip].filter(Boolean).join(" · ")}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {entries.length === LIMIT ? <p className="mt-2 text-sm text-slate-600">Showing the latest {LIMIT}.</p> : null}
    </>
  );
}
