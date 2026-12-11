import { z } from "zod";
import { UUID_PATTERN, line, paragraphs } from "@/lib/admin/schemas";

// The portal's Company page: details the buyer keeps up to date, and their delivery locations.
// Plain module (no server or browser APIs), so pages, actions and unit tests share it.

/** What a portal Owner may change about their company. Everything else stays with TerraTechBharat. */
export const companyDetailsSchema = z.object({
  legal_name: line("Registered name", 300),
  tax_id: line("Tax number", 60),
  billing_address: paragraphs("Billing address", 1000),
  phone: line("Phone", 60),
  website: line("Website", 300),
});
export type CompanyDetails = z.output<typeof companyDetailsSchema>;

/** The tax number's name in the buyer's country. */
export function taxIdLabel(country: string): string {
  if (country === "IN") return "GSTIN";
  if (country === "AE") return "TRN (VAT number)";
  return "Tax / VAT number";
}

export const LOCATION_KINDS = ["port", "site"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export const deliveryLocationSchema = z
  .object({
    kind: z.enum(LOCATION_KINDS, { message: "Choose a port or a site address" }),
    port_id: z.string().trim().default(""),
    name: line("Name", 200),
    address: paragraphs("Address", 1000),
    city: line("City", 120),
    country: line("Country", 120),
    contact_name: line("Contact name", 200),
    contact_phone: line("Contact phone", 60),
    notes: paragraphs("Notes", 1000),
    is_default: z
      .union([z.literal("on"), z.literal("true"), z.literal("")])
      .optional()
      .transform((value) => value === "on" || value === "true"),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "port" && !UUID_PATTERN.test(value.port_id)) {
      ctx.addIssue({ code: "custom", path: ["port_id"], message: "Choose the port" });
    }
    if (value.kind === "site" && !value.name) {
      ctx.addIssue({ code: "custom", path: ["name"], message: "Give the site a name, for example: NH-48 package 3 site" });
    }
    if (value.kind === "site" && !value.address) {
      ctx.addIssue({ code: "custom", path: ["address"], message: "Enter the site address" });
    }
  });
export type DeliveryLocationInput = z.output<typeof deliveryLocationSchema>;

export type DeliveryLocationRow = {
  id: string;
  buyer_id: string;
  kind: LocationKind;
  port_id: string | null;
  name: string;
  address: string;
  city: string;
  country: string;
  contact_name: string;
  contact_phone: string;
  notes: string;
  is_default: boolean;
};

export const DELIVERY_LOCATION_COLUMNS = "id, buyer_id, kind, port_id, name, address, city, country, contact_name, contact_phone, notes, is_default";

/** One line describing a location: "Mombasa, Kenya (port)" or "NH-48 site, Vadodara, India". */
export function locationLine(location: Pick<DeliveryLocationRow, "kind" | "name" | "city" | "country">): string {
  const place = [location.name, location.city, location.country].filter((part, index, all) => part && all.indexOf(part) === index).join(", ");
  return location.kind === "port" ? `${place} (port)` : place;
}
