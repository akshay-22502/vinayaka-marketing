import "server-only";
import { getServiceClient } from "@/lib/supabase/service";

// At most one email per buyer, and per email address, in any 24 hours, whatever sends it (a
// campaign or a template from the buyer's page). Every send claims its buyers first in
// public.buyer_email_log through the database (claim_buyer_emails), one claim at a time, so two
// sends running together cannot both reach a buyer, and only the server can make or clear claims.

export type ClaimItem = { buyerId: string; email: string };

/**
 * Claims the buyers who may be emailed now; returns buyer id to claim id for those. The others
 * had an email in the last 24 hours and must be skipped. Throws when the claim cannot be made,
 * so nothing is sent unchecked.
 */
export async function claimDailyEmails(items: readonly ClaimItem[], what: string): Promise<Map<string, string>> {
  if (items.length === 0) return new Map();
  const { data, error } = await getServiceClient().rpc("claim_buyer_emails", {
    p_items: items.map((item) => ({ buyer_id: item.buyerId, email: item.email })),
    p_what: what,
  });
  if (error) throw new Error(`Could not check the one-email-a-day limit: ${error.message}`);
  const rows = (data ?? []) as { buyer_id: string; claim_id: string }[];
  return new Map(rows.map((row) => [row.buyer_id, row.claim_id]));
}

/** Marks the sent claims, and frees the failed ones so those buyers can be tried again. Errors are only logged. */
export async function finishDailyEmails(sentClaimIds: readonly string[], failedClaimIds: readonly string[]): Promise<void> {
  if (sentClaimIds.length === 0 && failedClaimIds.length === 0) return;
  try {
    const { error } = await getServiceClient().rpc("finish_buyer_emails", { p_sent: sentClaimIds, p_failed: failedClaimIds });
    if (error) throw new Error(error.message);
  } catch (error) {
    // Unfinished claims still count for 24 hours, which errs on the side of sending less.
    console.error("Could not finish the one-email-a-day claims", error);
  }
}

/**
 * The same daily claim for suppliers (claim_supplier_emails): returns supplier id to claim id for
 * the suppliers who may be emailed now. Finish the claims with finishDailyEmails.
 */
export async function claimDailySupplierEmails(items: readonly { supplierId: string; email: string }[], what: string): Promise<Map<string, string>> {
  if (items.length === 0) return new Map();
  const { data, error } = await getServiceClient().rpc("claim_supplier_emails", {
    p_items: items.map((item) => ({ supplier_id: item.supplierId, email: item.email })),
    p_what: what,
  });
  if (error) throw new Error(`Could not check the one-email-a-day limit: ${error.message}`);
  const rows = (data ?? []) as { supplier_id: string; claim_id: string }[];
  return new Map(rows.map((row) => [row.supplier_id, row.claim_id]));
}
