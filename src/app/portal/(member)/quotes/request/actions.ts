"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { parseForm } from "@/lib/admin/schemas";
import { DELIVERY_LOCATION_COLUMNS, locationLine, type DeliveryLocationRow } from "@/lib/portal/company";
import { notePortalChange } from "@/lib/portal/notes";
import { categoryNames, notifyPortalRequest } from "@/lib/portal/request-server";
import { OTHER_LOCATION, PORTAL_REQUEST_SOURCE, portalRequestSchema, requestMessage, requestTeamCountry } from "@/lib/portal/requests";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";
import { getServiceClient } from "@/lib/supabase/service";

/**
 * Sends a quote request from the portal. Only an Owner or Buyer; the company, its phone and the
 * delivery location all come from the signed-in member's company, never from the form.
 */
export async function requestQuote(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { current, email } = await requirePortal();
  if (!portalCan(current.role, "request_quotes")) return failure({ [FORM_ERROR]: "Your role cannot ask for quotes. Ask an Owner or Buyer in your team." });
  const parsed = parseForm(portalRequestSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const input = parsed.data;
  const service = getServiceClient();

  // Only published categories are kept; anything else in the form is dropped.
  const names = await categoryNames(input.categories);
  const categories = input.categories.filter((slug) => names.has(slug));

  let delivery = "";
  if (input.location === OTHER_LOCATION) {
    delivery = input.other_location;
  } else if (input.location) {
    const { data } = await service.from("buyer_delivery_locations").select(DELIVERY_LOCATION_COLUMNS).eq("id", input.location).eq("buyer_id", current.buyer_id).maybeSingle();
    if (!data) return failure({ location: "Choose where to deliver" });
    delivery = locationLine(data as DeliveryLocationRow);
  }

  let fromQuote: { id: string; quote_number: string } | null = null;
  if (input.from_quotation_id) {
    const { data } = await service
      .from("sales_quotations")
      .select("id, quote_number")
      .eq("id", input.from_quotation_id)
      .eq("buyer_id", current.buyer_id)
      .in("status", ["sent", "accepted"])
      .maybeSingle();
    fromQuote = (data as { id: string; quote_number: string } | null) ?? null;
  }

  const buyer = await service.from("wholesale_buyers").select("phone").eq("id", current.buyer_id).maybeSingle();
  const memberRow = await service.from("portal_members").select("name").eq("id", current.id).maybeSingle();
  const name = ((memberRow.data as { name?: string } | null)?.name ?? "").trim() || email;

  const message = requestMessage(input, fromQuote?.quote_number ?? null) || "Please quote for the products chosen.";
  const country = requestTeamCountry(current.country);
  const saved = await service
    .from("quote_requests")
    .insert({
      name,
      company: current.company,
      email,
      phone: ((buyer.data as { phone?: string | null } | null)?.phone ?? "").trim(),
      country,
      categories,
      quantity: input.quantity || null,
      project_location: delivery || null,
      message,
      source: PORTAL_REQUEST_SOURCE,
      buyer_id: current.buyer_id,
      requested_by: email,
      from_quotation_id: fromQuote?.id ?? null,
    })
    .select("id")
    .single();
  if (saved.error) {
    console.error("Could not save the portal quote request", saved.error);
    return failure({ [FORM_ERROR]: "Could not send your request. Please try again." });
  }
  const requestId = saved.data.id as string;

  const products = categories.map((slug) => names.get(slug) ?? slug);
  await notePortalChange(current.buyer_id, email, `asked for a quote${products.length ? `: ${products.join(", ")}` : ""}${fromQuote ? ` (again, like ${fromQuote.quote_number})` : ""}.`);
  const emailed = await notifyPortalRequest({ requestId, country, company: current.company, by: email, products, quantity: input.quantity, delivery, message });
  if (emailed) await service.from("quote_requests").update({ email_sent: true }).eq("id", requestId);

  revalidatePath("/portal/quotes");
  revalidatePath("/portal");
  redirect("/portal/quotes?requested=1");
}
