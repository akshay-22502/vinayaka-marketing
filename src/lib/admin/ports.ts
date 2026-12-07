import { z } from "zod";
import { line, paragraphs } from "./schemas";

// Ports we ship from and deliver to (Admin > Ports). Quotations pick their port of loading and
// port of discharge from these. Plain module, shared by pages, actions and unit tests.

export const PORT_ROLES = ["loading", "discharge", "both"] as const;
export type PortRole = (typeof PORT_ROLES)[number];
export const PORT_ROLE_LABELS: Record<PortRole, string> = {
  loading: "We ship from it",
  discharge: "We deliver to it",
  both: "Both",
};

export const PORT_COLUMNS = "id, name, country, code, role, notes, sort_order";

export type PortRow = { id: string; name: string; country: string; code: string; role: PortRole; notes: string; sort_order: number };

export const PORT_TAKEN_MESSAGE = "This port is already in the list for this country";

export const portSchema = z.object({
  name: z.string({ error: "Enter the port's name" }).trim().min(1, "Enter the port's name").max(100, "Name must be 100 characters or fewer"),
  country: z.string({ error: "Enter the country" }).trim().min(1, "Enter the country").max(60, "Country must be 60 characters or fewer"),
  code: line("Port code", 10)
    .transform((value) => value.toUpperCase().replace(/\s+/g, ""))
    .refine((value) => value === "" || /^[A-Z]{2}[A-Z0-9]{3}$/.test(value), "A port code is 5 letters, for example INMUN"),
  role: z.enum(PORT_ROLES, { error: "Choose how the port is used" }),
  notes: paragraphs("Notes", 500),
  sort_order: z
    .string()
    .default("")
    .transform((value) => value.trim())
    .refine((value) => value === "" || /^-?\d{1,6}$/.test(value), "Enter a whole number")
    .transform((value) => (value === "" ? 0 : Number(value))),
});

/** "Mundra, India". */
export function portLabel(port: { name: string; country: string }): string {
  return `${port.name}, ${port.country}`;
}

/** Ports a quotation can ship from (role loading or both), or deliver to (discharge or both). */
export function portsFor(ports: PortRow[], use: "loading" | "discharge"): PortRow[] {
  return ports.filter((port) => port.role === use || port.role === "both");
}
