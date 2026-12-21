import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServiceClient } from "@/lib/supabase/service";
import type { SupplierEventAction } from "./rates";

type EventFields = {
  supplierId: string;
  action: SupplierEventAction;
  detail?: string;
  memberId?: string | null;
  supplierProductId?: string | null;
};

/**
 * Adds a line to a supplier's history. Errors are only logged: the change itself has been saved.
 *  - By an admin: written with the admin's own session (row level security checks it).
 *  - By a supplier's person: written by the server.
 */
export async function recordSupplierEvent(
  by: { kind: "admin"; supabase: SupabaseClient; userId: string; name: string } | { kind: "supplier"; userId: string; name: string },
  fields: EventFields,
): Promise<void> {
  const client = by.kind === "admin" ? by.supabase : getServiceClient();
  const { error } = await client.from("supplier_portal_events").insert({
    supplier_id: fields.supplierId,
    action: fields.action,
    detail: (fields.detail ?? "").slice(0, 500),
    member_id: fields.memberId ?? null,
    supplier_product_id: fields.supplierProductId ?? null,
    actor: by.userId,
    actor_kind: by.kind,
    actor_name: by.name.slice(0, 254),
  });
  if (error) console.error("Could not record the supplier history", error);
}
