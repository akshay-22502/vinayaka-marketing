import "server-only";
import { headers } from "next/headers";
import { clientIp } from "@/lib/quote/ip";
import { getServiceClient } from "@/lib/supabase/service";

// The sign-in log (Admin > Team > Sign-in log): every step of every team member's sign-in, so
// Akshay can see who signed in when, from where. Written by the server only (service role).

export const LOGIN_EVENTS = [
  "password_ok",
  "password_wrong",
  "code_sent",
  "code_ok",
  "code_wrong",
  "code_locked",
  "turned_off",
  "signed_out",
] as const;
export type LoginEvent = (typeof LOGIN_EVENTS)[number];

export const LOGIN_EVENT_LABELS: Record<LoginEvent, string> = {
  password_ok: "Password right, code needed",
  password_wrong: "Wrong password",
  code_sent: "Code emailed to you",
  code_ok: "Signed in",
  code_wrong: "Wrong code",
  code_locked: "Too many wrong codes",
  turned_off: "Tried to sign in while turned off",
  signed_out: "Signed out",
};

/** The team member an email address belongs to (active or not), from the admins table. */
export type TeamMember = { userId: string; name: string; email: string; active: boolean; roleName: string | null };

/** Null when there is none, or when the lookup fails (it is only for the log and the code email). */
export async function findTeamMember(match: { userId?: string; email?: string }): Promise<TeamMember | null> {
  try {
    return await lookUpTeamMember(match);
  } catch (error) {
    console.error("Could not look up the team member", error);
    return null;
  }
}

async function lookUpTeamMember(match: { userId?: string; email?: string }): Promise<TeamMember | null> {
  const service = getServiceClient();
  let query = service.from("admins").select("user_id, name, email, active, admin_roles(name)").limit(1);
  if (match.userId) query = query.eq("user_id", match.userId);
  else if (match.email) query = query.eq("email", match.email.trim().toLowerCase());
  else return null;
  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as { user_id: string; name: string; email: string; active: boolean; admin_roles: { name: string } | null };
  return { userId: row.user_id, name: row.name, email: row.email, active: row.active, roleName: row.admin_roles?.name ?? null };
}

/** A short description of the browser and device, from its user agent: "Chrome on Android". */
export function describeDevice(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  if (!ua) return "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /SamsungBrowser\//.test(ua)
        ? "Samsung Internet"
        : /CriOS\/|Chrome\//.test(ua)
          ? "Chrome"
          : /FxiOS\/|Firefox\//.test(ua)
            ? "Firefox"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Browser";
  const system = /iPhone|iPad|iPod/.test(ua)
    ? "iPhone/iPad"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return system ? `${browser} on ${system}` : browser;
}

/** Where this request comes from: IP address and device. */
export async function requestOrigin(): Promise<{ ip: string; device: string }> {
  const list = await headers();
  const ip = clientIp(list);
  return { ip: ip === "unknown" ? "" : ip.slice(0, 64), device: describeDevice(list.get("user-agent")).slice(0, 100) };
}

/** Adds a line to the sign-in log. Never throws: a failed write is only logged. */
export async function logSignIn(event: LoginEvent, who: { userId?: string | null; email?: string | null; name?: string | null }): Promise<void> {
  try {
    const { ip, device } = await requestOrigin();
    let name = who.name ?? null;
    let email = who.email ?? "";
    if (name === null && who.userId) {
      const member = await findTeamMember({ userId: who.userId });
      name = member?.name ?? "";
      email = email || member?.email || "";
    }
    const { error } = await getServiceClient()
      .from("admin_login_log")
      .insert({ user_id: who.userId ?? null, email: email.slice(0, 200), name: (name ?? "").slice(0, 100), event, ip, device });
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error("Could not write the sign-in log", error);
  }
}
