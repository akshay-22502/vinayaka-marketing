/**
 * Portal roles: what each member of a buyer company may do in /portal. The database stores the
 * role (portal_members.role); this file is the one list of what each role allows, for pages and
 * actions alike. Pure (no server or browser code), so tests and client components can import it.
 */

export const PORTAL_ROLES = ["owner", "buyer", "accounts", "viewer"] as const;
export type PortalRole = (typeof PORTAL_ROLES)[number];

export const PORTAL_ROLE_LABELS: Record<PortalRole, string> = {
  owner: "Owner",
  buyer: "Buyer",
  accounts: "Accounts",
  viewer: "Viewer",
};

/** One line per role, for the invite form and the portal's Team page. */
export const PORTAL_ROLE_HINTS: Record<PortalRole, string> = {
  owner: "Everything, including company details and adding or removing colleagues.",
  buyer: "Quotes, quote requests and messages.",
  accounts: "Quotes and invoices (view only), and messages.",
  viewer: "Can look at quotes only.",
};

export type PortalAbility =
  | "view_quotes"
  | "act_on_quotes"
  | "request_quotes"
  | "view_invoices"
  | "send_messages"
  | "edit_company"
  | "manage_team";

const ABILITIES: Record<PortalRole, ReadonlySet<PortalAbility>> = {
  owner: new Set(["view_quotes", "act_on_quotes", "request_quotes", "view_invoices", "send_messages", "edit_company", "manage_team"]),
  buyer: new Set(["view_quotes", "act_on_quotes", "request_quotes", "send_messages"]),
  accounts: new Set(["view_quotes", "view_invoices", "send_messages"]),
  viewer: new Set(["view_quotes"]),
};

export function isPortalRole(value: unknown): value is PortalRole {
  return typeof value === "string" && (PORTAL_ROLES as readonly string[]).includes(value);
}

/** Whether a member with `role` may do `ability`. Unknown roles may do nothing. */
export function portalCan(role: string, ability: PortalAbility): boolean {
  return isPortalRole(role) && ABILITIES[role].has(ability);
}

export const PORTAL_MEMBER_STATUSES = ["invited", "active", "removed"] as const;
export type PortalMemberStatus = (typeof PORTAL_MEMBER_STATUSES)[number];
export const PORTAL_MEMBER_STATUS_LABELS: Record<PortalMemberStatus, string> = {
  invited: "Invited, not signed in yet",
  active: "Active",
  removed: "Access removed",
};

/** An email address as the portal stores it (trimmed, lower case), or null when it is not one. */
export function cleanPortalEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/.test(email)) return null;
  return email;
}
