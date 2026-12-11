import "server-only";
import { getServiceClient } from "@/lib/supabase/service";

/**
 * Notes a buyer's change in the portal on their page in Admin > Buyers (Notes), so the admin sees
 * what changed and who changed it. Errors are only logged: the change itself has been saved.
 */
export async function notePortalChange(buyerId: string, who: string, what: string): Promise<void> {
  const { error } = await getServiceClient()
    .from("wholesale_buyer_notes")
    .insert({ buyer_id: buyerId, body: `Buyer portal: ${who} ${what}`.slice(0, 2000) });
  if (error) console.error("Could not note the portal change", error);
}
