import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { seesAllCountries, type AdminAccess } from "@/lib/admin/access";
import { loadContactIndex } from "./contacts";
import { readMessage, type Address, type MessageSummary } from "./imap";
import { matchContacts, type ContactIndex, type InboxFolder } from "./inbox";

// The info@ mailbox is shared. A team member limited to some countries only sees the emails to or
// from buyers and suppliers they can see (the contact index is loaded with their own session, so
// row level security has already left out the other countries). Emails from unknown senders are
// for those who see every country.

/** The other side of an email: the sender, or for our own sent emails the people it went to. */
export function otherSide(folder: InboxFolder, message: Pick<MessageSummary, "from" | "to"> & { cc?: Address[] }): Address[] {
  if (folder === "sent") return [...message.to, ...(message.cc ?? [])];
  return message.from ? [message.from] : [];
}

/** Whether a team member may see this email, given the contacts they can see. */
export function mayOpen(access: AdminAccess, folder: InboxFolder, message: Pick<MessageSummary, "from" | "to"> & { cc?: Address[] }, contacts: ContactIndex): boolean {
  if (seesAllCountries(access)) return true;
  return otherSide(folder, message).some((address) => matchContacts(address.address, contacts).length > 0);
}

/**
 * Reads the email again from the mailbox and says whether this admin may act on it. True for
 * admins who see every country, without opening the mailbox.
 */
export async function mayOpenMessage(access: AdminAccess, supabase: SupabaseClient, folder: InboxFolder, uid: number): Promise<boolean> {
  if (seesAllCountries(access)) return true;
  const [message, contacts] = await Promise.all([readMessage(folder, uid, false), loadContactIndex(supabase)]);
  return message !== null && mayOpen(access, folder, message, contacts);
}
