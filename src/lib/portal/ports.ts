import "server-only";
import { portLabel, type PortRow } from "@/lib/admin/ports";
import { getServiceClient } from "@/lib/supabase/service";

/** Ports a buyer can ask for delivery to (discharge or both), as select options. Read by the server: buyers cannot read Admin > Ports. */
export async function deliveryPortOptions(): Promise<{ value: string; label: string }[]> {
  const { data, error } = await getServiceClient()
    .from("ports")
    .select("id, name, country, role")
    .in("role", ["discharge", "both"])
    .order("country")
    .order("name");
  if (error) throw new Error(`Could not load ports: ${error.message}`);
  return ((data ?? []) as Pick<PortRow, "id" | "name" | "country">[]).map((port) => ({ value: port.id, label: portLabel(port) }));
}
