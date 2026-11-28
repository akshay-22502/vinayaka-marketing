import { UUID_PATTERN } from "@/lib/admin/schemas";
import { getPublicClient } from "@/lib/supabase/public";

export type UnsubscribeOutcome = "done" | "unknown" | "error";

/**
 * Opts out the buyer whose unsubscribe token this is (from the link in a campaign email). Uses
 * the anonymous client: the database function only accepts a matching token and does nothing else.
 */
export async function unsubscribe(token: string | null): Promise<UnsubscribeOutcome> {
  if (!token || !UUID_PATTERN.test(token)) return "unknown";
  const { data, error } = await getPublicClient().rpc("unsubscribe_buyer", { token });
  if (error) {
    console.error("Unsubscribe failed", error);
    return "error";
  }
  return data === true ? "done" : "unknown";
}
