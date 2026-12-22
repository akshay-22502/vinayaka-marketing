// Admin > Team: team members, roles and their section levels. Pure parsing of the forms, so it is
// unit-tested; the actions are in src/app/admin/(protected)/team/actions.ts.

import { z } from "zod";
import { countryName } from "@/lib/format";
import { ADMIN_SECTIONS, TEAM_COUNTRIES, supplierCountryName, type AdminSection, type SectionLevel } from "./access";
import { FORM_ERROR } from "./action-result";

/** Form fields of the section levels: one select per section, named "section_<section>". */
export function sectionFieldName(section: AdminSection): string {
  return `section_${section}`;
}

/** The value of a person's select that keeps the role's level. */
export const USE_ROLE = "role";

/**
 * Reads the section selects. For a role, "" or "0" leaves the section out (hidden); "1" and "2"
 * are view and edit. For a person (withRoleChoice), "role" means "as the role says" (no row), and
 * "0", "1", "2" are their own level. Anything else is an error on that field.
 */
export function parseSectionLevels(
  form: FormData,
  withRoleChoice: boolean,
): { ok: true; levels: Partial<Record<AdminSection, SectionLevel>> } | { ok: false; errors: Record<string, string> } {
  const levels: Partial<Record<AdminSection, SectionLevel>> = {};
  const errors: Record<string, string> = {};
  for (const section of ADMIN_SECTIONS) {
    const name = sectionFieldName(section);
    const raw = form.get(name);
    const value = typeof raw === "string" ? raw : "";
    if (withRoleChoice && (value === USE_ROLE || value === "")) continue;
    if (!withRoleChoice && (value === "" || value === "0")) continue;
    if (value === "0" || value === "1" || value === "2") levels[section] = Number(value) as SectionLevel;
    else errors[name] = "Choose a level";
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, levels };
}

/** Rows for admin_role_sections / admin_user_sections. */
export function levelRows<K extends string>(key: K, id: string, levels: Partial<Record<AdminSection, SectionLevel>>) {
  return (Object.entries(levels) as [AdminSection, SectionLevel][]).map(([section, level]) => ({ [key]: id, section, level }) as Record<K, string> & {
    section: AdminSection;
    level: SectionLevel;
  });
}

export const roleSchema = z.object({
  name: z.string({ error: "Give the role a name" }).trim().min(1, "Give the role a name").max(60, "Keep the name under 60 characters"),
  description: z.string().trim().max(300, "Keep it under 300 characters").optional().default(""),
});

export const ROLE_TAKEN_MESSAGE = "Another role already has this name";

/** "all" = every country; "some" = the ticked ones. */
export type CountryChoice = { ok: true; countries: string[] | null } | { ok: false; errors: Record<string, string> };

export function parseCountries(form: FormData): CountryChoice {
  const mode = form.get("country_mode");
  if (mode === "all") return { ok: true, countries: null };
  if (mode !== "some") return { ok: false, errors: { country_mode: "Choose all countries or some" } };
  const allowed = new Set(TEAM_COUNTRIES);
  const ticked = [...new Set(form.getAll("countries").filter((value): value is string => typeof value === "string" && allowed.has(value)))];
  if (ticked.length === 0) return { ok: false, errors: { countries: "Tick at least one country, or choose All countries" } };
  return { ok: true, countries: ticked };
}

export const PASSWORD_MIN = 10;
export const PASSWORD_HINT = `At least ${PASSWORD_MIN} characters. Give it to them on WhatsApp or a call, not in this chat. They can change it themselves later under Change password in the menu.`;

const password = z
  .string({ error: "Set a password" })
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(72, "Keep the password under 72 characters");

const roleId = z
  .string()
  .trim()
  .transform((value) => value || null)
  .pipe(z.uuid("Choose a role from the list").nullable());

const memberFields = {
  name: z.string({ error: "Enter their name" }).trim().min(1, "Enter their name").max(100, "Keep the name under 100 characters"),
  role_id: roleId,
  code_email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200, "Keep the email under 200 characters")
    .pipe(z.union([z.literal(""), z.email("Enter a valid email address, or leave it blank")]))
    .optional()
    .transform((value) => value ?? ""),
};

export const newMemberSchema = z.object({
  ...memberFields,
  email: z.string({ error: "Enter their email" }).trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  password,
});

export const memberSchema = z.object(memberFields);

export const passwordSchema = z.object({ password });

export const EMAIL_TAKEN_MESSAGE = "This email already has an account. Use another email.";
export const SUPER_ADMIN_MESSAGE = "Super admins can only be changed in the database.";

/** A field error for the whole form, when the levels or countries fail. */
export function formError(message: string): Record<string, string> {
  return { [FORM_ERROR]: message };
}

/** What a team member row looks like on the list and edit pages. */
export type TeamMemberRow = {
  user_id: string;
  name: string;
  email: string;
  is_super: boolean;
  active: boolean;
  role_id: string | null;
  countries: string[] | null;
  /** Where their sign-in and data codes go; blank = the main code address (the super admin). */
  code_email: string;
  created_at: string;
};
export const TEAM_MEMBER_COLUMNS = "user_id, name, email, is_super, active, role_id, countries, code_email, created_at";

export type RoleRow = { id: string; name: string; description: string };
export type LevelRow = { section: string; level: number };

/** "All countries", or the names: "UAE, China". */
export function countriesText(countries: string[] | null): string {
  if (countries === null) return "All countries";
  return countries.map((code) => supplierCountryName(code) ?? countryName(code)).join(", ");
}
