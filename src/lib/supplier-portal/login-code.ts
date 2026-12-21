import "server-only";
import { createHash } from "node:crypto";
import { maskEmail, newCode } from "@/lib/admin/login-code";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";

// Supplier portal sign-in: the person types their email, gets a 6-digit code there (sent from
// info@), and types it in. Only addresses with supplier access get a code; the form says the same
// thing either way. Codes are kept in the buyer portal's table (portal_login_codes) but hashed with
// another prefix, so a code made for one portal never works in the other.

export const SUPPLIER_CODE_TTL_SECONDS = 15 * 60;

/** What is stored instead of the code. */
export function hashSupplierCode(email: string, code: string): string {
  return createHash("sha256").update(`supplier:${email}:${code}`).digest("hex");
}

/** Whether the address may sign in to the supplier portal (has at least one live login). */
export async function hasSupplierAccess(email: string): Promise<boolean> {
  const { count, error } = await getServiceClient()
    .from("supplier_portal_members")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .neq("status", "removed");
  if (error) throw new Error(`Could not check supplier access: ${error.message}`);
  return (count ?? 0) > 0;
}

export type SendSupplierCodeResult = { ok: true; maskedTo: string } | { ok: false; error: string };

/** Makes a new code for the address (retiring older ones) and emails it there. */
export async function sendSupplierCode(email: string): Promise<SendSupplierCodeResult> {
  const code = newCode();
  const stored = await getServiceClient().rpc("create_portal_login_code", {
    p_email: email,
    p_code_hash: hashSupplierCode(email, code),
    p_ttl_seconds: SUPPLIER_CODE_TTL_SECONDS,
  });
  if (stored.error) {
    console.error("Could not store the supplier sign-in code", stored.error);
    return { ok: false, error: "We could not make a sign-in code just now. Please try again." };
  }

  const minutes = SUPPLIER_CODE_TTL_SECONDS / 60;
  try {
    await createMailer().send({
      to: email,
      subject: `${code} is your TerraTechBharat supplier sign-in code`,
      text: [
        `Your TerraTechBharat supplier portal sign-in code is ${code}`,
        "",
        `It works for ${minutes} minutes. If you did not ask for it, you can ignore this email.`,
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p>Your TerraTechBharat supplier portal sign-in code is</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#253F70;margin:8px 0 16px">${code}</p>
<p>It works for ${minutes} minutes. If you did not ask for it, you can ignore this email.</p>
</div>`,
    });
  } catch (error) {
    console.error("Could not email the supplier sign-in code", error);
    return { ok: false, error: "We could not email the sign-in code. Please try again in a minute." };
  }
  return { ok: true, maskedTo: maskEmail(email) };
}

export type CheckSupplierCodeOutcome = "ok" | "wrong" | "too_many" | "expired" | "error";

/** Checks a typed code for the address. */
export async function checkSupplierCode(email: string, code: string): Promise<CheckSupplierCodeOutcome> {
  const { data, error } = await getServiceClient().rpc("verify_portal_login_code", {
    p_email: email,
    p_code_hash: hashSupplierCode(email, code),
  });
  if (error) {
    console.error("Could not check the supplier sign-in code", error);
    return "error";
  }
  return data === "ok" || data === "wrong" || data === "too_many" || data === "expired" ? data : "error";
}
