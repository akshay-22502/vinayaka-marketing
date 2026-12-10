import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAdminSection, isSectionLevel, type AdminSection, type SectionLevel } from "./access";
import type { LevelRow, RoleRow } from "./team";

export type Levels = Partial<Record<AdminSection, SectionLevel>>;

/** Section rows to a map, dropping anything unknown. */
export function toLevels(rows: readonly LevelRow[]): Levels {
  const levels: Levels = {};
  for (const row of rows) if (isAdminSection(row.section) && isSectionLevel(row.level)) levels[row.section] = row.level;
  return levels;
}

/** Every role with its section levels, by name. */
export async function loadRoles(supabase: SupabaseClient): Promise<(RoleRow & { levels: Levels })[]> {
  const [roles, sections] = await Promise.all([
    supabase.from("admin_roles").select("id, name, description").order("name"),
    supabase.from("admin_role_sections").select("role_id, section, level"),
  ]);
  if (roles.error) throw new Error(`Could not load the roles: ${roles.error.message}`);
  if (sections.error) throw new Error(`Could not load the role sections: ${sections.error.message}`);
  const byRole = new Map<string, LevelRow[]>();
  for (const row of (sections.data ?? []) as (LevelRow & { role_id: string })[]) {
    byRole.set(row.role_id, [...(byRole.get(row.role_id) ?? []), row]);
  }
  return ((roles.data ?? []) as RoleRow[]).map((role) => ({ ...role, levels: toLevels(byRole.get(role.id) ?? []) }));
}
