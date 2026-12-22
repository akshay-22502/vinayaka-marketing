import "server-only";
import { getServiceClient } from "@/lib/supabase/service";

/**
 * Where an admin's emailed codes go. A team member with their own code address
 * (admins.code_email, set by a super admin in Admin > Team) gets their codes themselves
 * (`own: true`); everyone else's codes go to the main address in admin_security.login_code_email,
 * for the super admin to pass on. Null when neither is set or the lookup fails.
 */
export async function codeAddressFor(userId: string): Promise<{ to: string; own: boolean } | null> {
  const service = getServiceClient();
  const [member, settings] = await Promise.all([
    service.from("admins").select("code_email, is_super").eq("user_id", userId).maybeSingle(),
    service.from("admin_security").select("login_code_email").maybeSingle(),
  ]);
  if (member.error) console.error("Could not read the code address", member.error);
  const row = member.data as { code_email?: string | null; is_super?: boolean } | null;
  const own = row && !row.is_super ? row.code_email?.trim() : "";
  if (own) return { to: own, own: true };
  if (settings.error) console.error("Could not read the main code address", settings.error);
  const main = (settings.data as { login_code_email?: string } | null)?.login_code_email?.trim();
  return main ? { to: main, own: false } : null;
}
