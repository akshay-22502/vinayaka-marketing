import { z } from "zod";
import { UUID_PATTERN, line, paragraphs } from "@/lib/admin/schemas";

// The portal's "Ask for a quote" form, and how a buyer sees their requests. Plain module (no server
// or browser APIs), so pages, actions and unit tests share it.

/** Marks a request as sent from the portal in quote_requests.source ("From buyer portal" in admin). */
export const PORTAL_REQUEST_SOURCE = "buyer portal";

/** The delivery choice for "somewhere else": the buyer types it. */
export const OTHER_LOCATION = "other";

const CATEGORIES_MAX = 20;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const portalRequestSchema = z
  .object({
    categories: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .transform((value) => {
        const list = value === undefined ? [] : Array.isArray(value) ? value : [value];
        return [...new Set(list.map((slug) => slug.trim()).filter((slug) => slug.length <= 100 && SLUG.test(slug)))];
      })
      .pipe(z.array(z.string()).max(CATEGORIES_MAX, `Choose at most ${CATEGORIES_MAX} products`)),
    quantity: line("Quantity", 200),
    location: z.string().trim().default(""),
    other_location: line("Delivery place", 200),
    needed_by: line("Needed by", 100),
    message: paragraphs("Details", 5000),
    from_quotation_id: z
      .string()
      .trim()
      .default("")
      .refine((value) => value === "" || UUID_PATTERN.test(value), "This quotation could not be found"),
  })
  .superRefine((value, ctx) => {
    if (value.categories.length === 0 && !value.message) {
      ctx.addIssue({ code: "custom", path: ["message"], message: "Choose a product or tell us what you need" });
    }
    if (value.message.length > 0 && value.message.length < 2) {
      ctx.addIssue({ code: "custom", path: ["message"], message: "Tell us a little more" });
    }
    if (value.location !== "" && value.location !== OTHER_LOCATION && !UUID_PATTERN.test(value.location)) {
      ctx.addIssue({ code: "custom", path: ["location"], message: "Choose where to deliver" });
    }
    if (value.location === OTHER_LOCATION && !value.other_location) {
      ctx.addIssue({ code: "custom", path: ["other_location"], message: "Enter the port or site to deliver to" });
    }
  });
export type PortalRequestInput = z.output<typeof portalRequestSchema>;

/** quote_requests.status as the buyer sees it. */
export const PORTAL_REQUEST_STATUS_LABELS: Record<string, string> = {
  new: "Received",
  contacted: "We are working on it",
  quoted: "Quoted",
  closed: "Closed",
};

export function portalRequestStatusLabel(status: string): string {
  return PORTAL_REQUEST_STATUS_LABELS[status] ?? "Received";
}

/** quote_requests.country is the team that handles it: the UAE team for UAE buyers, India for everyone else. */
export function requestTeamCountry(buyerCountry: string): "IN" | "AE" {
  return buyerCountry === "AE" ? "AE" : "IN";
}

/** The message saved on the request: the buyer's details, then when they need it. */
export function requestMessage(input: Pick<PortalRequestInput, "message" | "needed_by">, fromQuoteNumber: string | null): string {
  return [
    fromQuoteNumber ? `Same as quotation ${fromQuoteNumber}, please quote again.` : "",
    input.message,
    input.needed_by ? `Needed by: ${input.needed_by}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

type RepeatItem = { product_name: string; grade: string; quantity_sqm: number | string };

/** The details prefilled by "Request again": one line per product of the earlier quotation. */
export function repeatDetails(items: RepeatItem[]): string {
  return items
    .map((item) => {
      const name = [item.product_name, item.grade].filter(Boolean).join(" - ");
      const qty = Number(item.quantity_sqm);
      return Number.isFinite(qty) && qty > 0 ? `${name}: ${qty.toLocaleString("en-IN")} m²` : name;
    })
    .join("\n");
}

export type PortalRequestRow = {
  id: string;
  categories: string[];
  quantity: string | null;
  project_location: string | null;
  message: string;
  status: string;
  requested_by: string;
  created_at: string;
};

export const PORTAL_REQUEST_COLUMNS = "id, categories, quantity, project_location, message, status, requested_by, created_at";
