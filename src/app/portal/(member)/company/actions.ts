"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";
import { companyDetailsSchema, deliveryLocationSchema } from "@/lib/portal/company";
import { notePortalChange } from "@/lib/portal/notes";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";
import { getServiceClient } from "@/lib/supabase/service";

// The portal's Company page. Only an Owner may change anything. The company is always the one the
// member is signed in for (from the session), never an id from the form. Writes go through the
// server's service role after these checks, because buyers have no write access to these tables.

const NOT_ALLOWED = "Only an Owner of your company can change this. Ask your Owner, or write to info@terratechbharat.com.";
const SAVE_FAILED = "Could not save. Please try again.";

async function requireOwner() {
  const session = await requirePortal();
  return { ...session, allowed: portalCan(session.current.role, "edit_company") };
}

/** Saves the company details (registered name, tax number, billing address, phone, website). */
export async function saveCompanyDetails(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { current, email, allowed } = await requireOwner();
  if (!allowed) return failure({ [FORM_ERROR]: NOT_ALLOWED });
  const parsed = parseForm(companyDetailsSchema, form);
  if (!parsed.ok) return failure(parsed.errors);

  const { error } = await getServiceClient().from("wholesale_buyers").update(parsed.data).eq("id", current.buyer_id);
  if (error) {
    console.error("Could not save portal company details", error);
    return failure({ [FORM_ERROR]: SAVE_FAILED });
  }
  await notePortalChange(current.buyer_id, email, "updated the company details.");
  revalidatePath("/portal/company");
  return { ok: true };
}

/** The location `id` if it belongs to the member's current company. */
async function ownLocation(id: string, buyerId: string): Promise<{ id: string; name: string } | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const { data } = await getServiceClient().from("buyer_delivery_locations").select("id, name, buyer_id").eq("id", id).maybeSingle();
  const row = data as { id: string; name: string; buyer_id: string } | null;
  return row && row.buyer_id === buyerId ? row : null;
}

/** Adds a delivery location (no `id` in the form) or saves one. */
export async function saveDeliveryLocation(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { current, email, allowed } = await requireOwner();
  if (!allowed) return failure({ [FORM_ERROR]: NOT_ALLOWED });
  const parsed = parseForm(deliveryLocationSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const input = parsed.data;
  const service = getServiceClient();

  // A port comes from the port list; its name and country are copied onto the location.
  let row: Record<string, unknown> = { ...input, port_id: null };
  if (input.kind === "port") {
    const port = await service.from("ports").select("id, name, country, role").eq("id", input.port_id).maybeSingle();
    const found = port.data as { id: string; name: string; country: string; role: string } | null;
    if (!found || found.role === "loading") return failure({ port_id: "Choose a port from the list" });
    row = { ...row, port_id: found.id, name: found.name, country: found.country, address: "", city: "" };
  }

  const rawId = String(form.get("id") ?? "");
  let id: string;
  if (rawId) {
    const existing = await ownLocation(rawId, current.buyer_id);
    if (!existing) return failure({ [FORM_ERROR]: "This location no longer exists. Reload the page." });
    id = existing.id;
  } else {
    const { count } = await service.from("buyer_delivery_locations").select("id", { count: "exact", head: true }).eq("buyer_id", current.buyer_id);
    if ((count ?? 0) >= 50) return failure({ [FORM_ERROR]: "You already have 50 delivery locations. Delete one you no longer use first." });
    // The first location is the default.
    if ((count ?? 0) === 0) row.is_default = true;
    id = "";
  }

  if (row.is_default) {
    const cleared = await service.from("buyer_delivery_locations").update({ is_default: false }).eq("buyer_id", current.buyer_id).eq("is_default", true);
    if (cleared.error) return failure({ [FORM_ERROR]: SAVE_FAILED });
  }
  const saved = id
    ? await service.from("buyer_delivery_locations").update(row).eq("id", id).eq("buyer_id", current.buyer_id)
    : await service.from("buyer_delivery_locations").insert({ ...row, buyer_id: current.buyer_id });
  if (saved.error) {
    console.error("Could not save the delivery location", saved.error);
    return failure({ [FORM_ERROR]: SAVE_FAILED });
  }
  await notePortalChange(current.buyer_id, email, `${id ? "changed" : "added"} the delivery location "${String(row.name)}".`);
  revalidatePath("/portal/company");
  redirect("/portal/company?saved=location");
}

/** Deletes a delivery location (form field: id). */
export async function deleteDeliveryLocation(form: FormData): Promise<void> {
  const { current, email, allowed } = await requireOwner();
  if (!allowed) redirect("/portal/company");
  const location = await ownLocation(String(form.get("id") ?? ""), current.buyer_id);
  if (location) {
    await getServiceClient().from("buyer_delivery_locations").delete().eq("id", location.id).eq("buyer_id", current.buyer_id);
    await notePortalChange(current.buyer_id, email, `deleted the delivery location "${location.name}".`);
  }
  revalidatePath("/portal/company");
  redirect("/portal/company?saved=deleted");
}

/** Makes a location the default one (form field: id). */
export async function makeDefaultLocation(form: FormData): Promise<void> {
  const { current, allowed } = await requireOwner();
  if (!allowed) redirect("/portal/company");
  const location = await ownLocation(String(form.get("id") ?? ""), current.buyer_id);
  if (location) {
    const service = getServiceClient();
    await service.from("buyer_delivery_locations").update({ is_default: false }).eq("buyer_id", current.buyer_id).eq("is_default", true);
    await service.from("buyer_delivery_locations").update({ is_default: true }).eq("id", location.id).eq("buyer_id", current.buyer_id);
  }
  revalidatePath("/portal/company");
  redirect("/portal/company?saved=default");
}
