import { isTrackingToken } from "@/lib/campaigns/open-tracking";
import { getPublicClient } from "@/lib/supabase/public";

/**
 * Counts an open or a click for the email with this tracking token. Uses the anonymous client: the
 * database functions only accept a matching token and do nothing else. Never throws, because the
 * image or the redirect must work even if counting fails.
 */
export async function recordEmailEvent(kind: "open" | "click", token: string): Promise<void> {
  if (!isTrackingToken(token)) return;
  try {
    const { error } = await getPublicClient().rpc(kind === "open" ? "record_email_open" : "record_email_click", { token });
    if (error) console.error(`Could not record an email ${kind}`, error);
  } catch (error) {
    console.error(`Could not record an email ${kind}`, error);
  }
}
