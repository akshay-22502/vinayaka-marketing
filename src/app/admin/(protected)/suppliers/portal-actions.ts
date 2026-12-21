"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FORM_ERROR, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { hitRateLimits } from "@/lib/admin/rate-limit";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN, parseForm } from "@/lib/admin/schemas";
import { ADMIN_EMAIL_MESSAGE, ensurePortalUser } from "@/lib/portal/invite";
import { cleanPortalEmail } from "@/lib/portal/roles";
import { recordSupplierEvent } from "@/lib/supplier-portal/events";
import { sendSupplierInvite } from "@/lib/supplier-portal/invite";
import { supplierProductName, supplierProductSchema, supplierRateSchema } from "@/lib/supplier-portal/rates";

// Supplier portal on a supplier's page in Admin > Suppliers: logins for the supplier's people, the
// products the supplier offers, and prices entered by an admin. Written with the admin's own session
// (row level security checks section and country); only a new auth user is made with the service
// role. Every change is added to the supplier's history (supplier_portal_events).

const BAD_SUPPLIER = "This supplier could not be found. Reload the page and try again.";
const INVITES_PER_HOUR = { max: 30, windowSeconds: 60 * 60 };

type Admin = Awaited<ReturnType<typeof requireAdmin>>;

function actor(admin: Admin) {
  return { kind: "admin" as const, supabase: admin.supabase, userId: admin.userId, name: admin.access.name || "Admin" };
}

function refresh(supplierId: string): void {
  revalidatePath(`/admin/suppliers/${supplierId}`);
  revalidatePath(`/admin/suppliers/${supplierId}/history`);
  revalidatePath("/admin/supplier-rates");
}

async function supplierName(admin: Admin, supplierId: string): Promise<string | null> {
  const { data } = await admin.supabase.from("suppliers").select("name").eq("id", supplierId).maybeSingle();
  return (data as { name?: string } | null)?.name ?? null;
}

// Logins ------------------------------------------------------------------------------------------

/**
 * Gives a person at the supplier a login and emails them the sign-in link. Form fields: supplier_id,
 * person (a person id at this supplier, or empty), email, name. An address that had a login before,
 * even a removed one, gets it back.
 */
export async function giveSupplierLogin(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const admin = await requireAdmin("suppliers", "edit");
  const { supabase, userId } = admin;

  const supplierId = String(form.get("supplier_id") ?? "");
  if (!UUID_PATTERN.test(supplierId)) return failure({ [FORM_ERROR]: BAD_SUPPLIER });

  let personId: string | null = null;
  let email = cleanPortalEmail(form.get("email"));
  let name = String(form.get("name") ?? "").trim().slice(0, 200);
  const rawPerson = String(form.get("person") ?? "");
  if (rawPerson) {
    if (!UUID_PATTERN.test(rawPerson)) return failure({ person: "Choose a person from the list" });
    const person = await supabase.from("people").select("id, title, name, email").eq("id", rawPerson).eq("supplier_id", supplierId).maybeSingle();
    if (person.error) return dbFailure(person.error);
    if (!person.data) return failure({ person: "This person is not at this supplier any more. Reload the page." });
    const p = person.data as { id: string; title: string; name: string; email: string };
    personId = p.id;
    name ||= `${p.title} ${p.name}`.trim();
    email ||= cleanPortalEmail(p.email.split(/[\s,;]+/)[0]);
  }
  if (!email) return failure({ email: rawPerson ? "This person has no email. Type one here." : "Type a valid email address" });

  if (!(await hitRateLimits([[`supplier-invite:${userId}`, INVITES_PER_HOUR]]))) {
    return failure({ [FORM_ERROR]: "Too many invites in an hour. Please wait a little and try again." });
  }

  const supplier = await supplierName(admin, supplierId);
  if (!supplier) return failure({ [FORM_ERROR]: BAD_SUPPLIER });

  const user = await ensurePortalUser(email);
  if (!user.ok) return failure({ email: user.error });

  const existing = await supabase.from("supplier_portal_members").select("id, status").eq("supplier_id", supplierId).eq("email", email).maybeSingle();
  if (existing.error) return dbFailure(existing.error);
  const previous = existing.data as { id: string; status: string } | null;
  const row = { name, person_id: personId, user_id: user.userId, invited_by: userId, invited_at: new Date().toISOString() };
  const saved = previous
    ? await supabase
        .from("supplier_portal_members")
        .update({ ...row, status: previous.status === "removed" ? "invited" : previous.status })
        .eq("id", previous.id)
        .select("id")
        .single()
    : await supabase
        .from("supplier_portal_members")
        .insert({ ...row, supplier_id: supplierId, email, status: "invited" })
        .select("id")
        .single();
  if (saved.error) {
    if ((saved.error as { code?: string }).code === "23514" && /admin/.test(saved.error.message)) return failure({ email: ADMIN_EMAIL_MESSAGE });
    return dbFailure(saved.error);
  }
  const memberId = (saved.data as { id: string }).id;
  const action = !previous ? "access_given" : previous.status === "removed" ? "access_restored" : "invite_sent";
  await recordSupplierEvent(actor(admin), { supplierId, action, detail: name ? `${name} <${email}>` : email, memberId });

  try {
    await sendSupplierInvite({ email, name }, supplier);
  } catch (error) {
    console.error("Could not email the supplier invite", error);
    refresh(supplierId);
    return failure({ [FORM_ERROR]: `The login was given, but the invite email could not be sent. Use "Send invite again" in a minute.` });
  }

  refresh(supplierId);
  return { ok: true };
}

type MemberRow = { id: string; supplier_id: string; email: string; name: string; status: string };

async function loadMember(id: string): Promise<{ admin: Admin; member: MemberRow | null }> {
  const admin = await requireAdmin("suppliers", "edit");
  if (!UUID_PATTERN.test(id)) return { admin, member: null };
  const { data } = await admin.supabase.from("supplier_portal_members").select("id, supplier_id, email, name, status").eq("id", id).maybeSingle();
  return { admin, member: (data as MemberRow | null) ?? null };
}

function back(supplierId: string, note: string, anchor = "supplier-portal-heading"): never {
  refresh(supplierId);
  redirect(`/admin/suppliers/${supplierId}?portal=${note}#${anchor}`);
}

const who = (member: MemberRow) => (member.name ? `${member.name} <${member.email}>` : member.email);

/** Takes a login away (form field: id). They are out of the portal on their next page. */
export async function removeSupplierLogin(form: FormData): Promise<void> {
  const { admin, member } = await loadMember(String(form.get("id") ?? ""));
  if (!member) redirect("/admin/suppliers");
  const { error } = await admin.supabase.from("supplier_portal_members").update({ status: "removed" }).eq("id", member.id);
  if (!error) await recordSupplierEvent(actor(admin), { supplierId: member.supplier_id, action: "access_removed", detail: who(member), memberId: member.id });
  back(member.supplier_id, error ? "failed" : "removed");
}

/** Emails the invite again; a removed login is given back first (form field: id). */
export async function resendSupplierInvite(form: FormData): Promise<void> {
  const { admin, member } = await loadMember(String(form.get("id") ?? ""));
  if (!member) redirect("/admin/suppliers");
  if (!(await hitRateLimits([[`supplier-invite:${admin.userId}`, INVITES_PER_HOUR]]))) back(member.supplier_id, "limit");
  if (member.status === "removed") {
    const { error } = await admin.supabase
      .from("supplier_portal_members")
      .update({ status: "invited", invited_at: new Date().toISOString() })
      .eq("id", member.id);
    if (error) back(member.supplier_id, "failed");
  }
  const supplier = (await supplierName(admin, member.supplier_id)) ?? "your company";
  try {
    await sendSupplierInvite({ email: member.email, name: member.name }, supplier);
  } catch (error) {
    console.error("Could not email the supplier invite", error);
    back(member.supplier_id, "email-failed");
  }
  await recordSupplierEvent(actor(admin), {
    supplierId: member.supplier_id,
    action: member.status === "removed" ? "access_restored" : "invite_sent",
    detail: who(member),
    memberId: member.id,
  });
  back(member.supplier_id, "sent");
}

// Products ------------------------------------------------------------------------------------------

/** Adds a product (and grade) to the supplier's list, or puts a removed one back. */
export async function addSupplierProduct(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const admin = await requireAdmin("suppliers", "edit");
  const { supabase } = admin;
  const parsed = parseForm(supplierProductSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const { supplier_id: supplierId, item, notes } = parsed.data;

  const product = await supabase.from("products").select("id, name").eq("id", item.product_id).maybeSingle();
  if (product.error) return dbFailure(product.error);
  if (!product.data) return failure({ item: "This product no longer exists. Reload the page." });
  let grade = "";
  if (item.spec_model_id) {
    const model = await supabase.from("spec_models").select("id, code, product_id").eq("id", item.spec_model_id).maybeSingle();
    if (model.error) return dbFailure(model.error);
    const m = model.data as { code: string; product_id: string } | null;
    if (!m || m.product_id !== item.product_id) return failure({ item: "This grade no longer exists. Reload the page." });
    grade = m.code;
  }
  const productName = (product.data as { name: string }).name;

  let query = supabase.from("supplier_products").select("id, active").eq("supplier_id", supplierId).eq("product_id", item.product_id);
  query = item.spec_model_id ? query.eq("spec_model_id", item.spec_model_id) : query.is("spec_model_id", null);
  const existing = await query.maybeSingle();
  if (existing.error) return dbFailure(existing.error);
  const found = existing.data as { id: string; active: boolean } | null;
  if (found?.active) return failure({ item: "This product is already on the supplier's list." });

  const saved = found
    ? await supabase.from("supplier_products").update({ active: true, notes, product_name: productName, grade }).eq("id", found.id).select("id").single()
    : await supabase
        .from("supplier_products")
        .insert({ supplier_id: supplierId, product_id: item.product_id, spec_model_id: item.spec_model_id, product_name: productName, grade, notes })
        .select("id")
        .single();
  if (saved.error) return dbFailure(saved.error);
  await recordSupplierEvent(actor(admin), {
    supplierId,
    action: found ? "product_restored" : "product_added",
    detail: supplierProductName({ product_name: productName, grade }),
    supplierProductId: (saved.data as { id: string }).id,
  });
  refresh(supplierId);
  return { ok: true };
}

type ProductRow = { id: string; supplier_id: string; product_name: string; grade: string; active: boolean; notes: string };

async function loadProduct(id: string): Promise<{ admin: Admin; product: ProductRow | null }> {
  const admin = await requireAdmin("suppliers", "edit");
  if (!UUID_PATTERN.test(id)) return { admin, product: null };
  const { data } = await admin.supabase.from("supplier_products").select("id, supplier_id, product_name, grade, active, notes").eq("id", id).maybeSingle();
  return { admin, product: (data as ProductRow | null) ?? null };
}

/** Takes a product off the supplier's list (kept, with its prices, and can be added back). Form field: id. */
export async function removeSupplierProduct(form: FormData): Promise<void> {
  const { admin, product } = await loadProduct(String(form.get("id") ?? ""));
  if (!product) redirect("/admin/suppliers");
  const { error } = await admin.supabase.from("supplier_products").update({ active: false }).eq("id", product.id);
  if (!error) {
    await recordSupplierEvent(actor(admin), { supplierId: product.supplier_id, action: "product_removed", detail: supplierProductName(product), supplierProductId: product.id });
  }
  back(product.supplier_id, error ? "failed" : "product-removed", "supplier-products-heading");
}

/** Puts a removed product back on the list. Form field: id. */
export async function restoreSupplierProduct(form: FormData): Promise<void> {
  const { admin, product } = await loadProduct(String(form.get("id") ?? ""));
  if (!product) redirect("/admin/suppliers");
  const { error } = await admin.supabase.from("supplier_products").update({ active: true }).eq("id", product.id);
  if (!error) {
    await recordSupplierEvent(actor(admin), { supplierId: product.supplier_id, action: "product_restored", detail: supplierProductName(product), supplierProductId: product.id });
  }
  back(product.supplier_id, error ? "failed" : "product-restored", "supplier-products-heading");
}

/** Changes the note the supplier sees on a product. Form fields: id, notes. */
export async function saveSupplierProductNote(form: FormData): Promise<void> {
  const { admin, product } = await loadProduct(String(form.get("id") ?? ""));
  if (!product) redirect("/admin/suppliers");
  const notes = String(form.get("notes") ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 500);
  if (notes === product.notes) back(product.supplier_id, "note", "supplier-products-heading");
  const { error } = await admin.supabase.from("supplier_products").update({ notes }).eq("id", product.id);
  if (!error) {
    await recordSupplierEvent(actor(admin), {
      supplierId: product.supplier_id,
      action: "product_note_changed",
      detail: `${supplierProductName(product)}: ${notes || "(no note)"}`,
      supplierProductId: product.id,
    });
  }
  back(product.supplier_id, error ? "failed" : "note", "supplier-products-heading");
}

// Prices entered by an admin (for example a price given on the phone) -------------------------------

export async function saveSupplierRateAsAdmin(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const admin = await requireAdmin("suppliers", "edit");
  const parsed = parseForm(supplierRateSchema, form);
  if (!parsed.ok) return failure(parsed.errors);
  const input = parsed.data;
  const product = await admin.supabase.from("supplier_products").select("id, supplier_id, active").eq("id", input.supplier_product_id).maybeSingle();
  if (product.error) return dbFailure(product.error);
  const row = product.data as { id: string; supplier_id: string; active: boolean } | null;
  if (!row || !row.active) return failure({ [FORM_ERROR]: "This product is no longer on the supplier's list. Reload the page." });

  const { error } = await admin.supabase.from("supplier_rates").insert({
    supplier_product_id: row.id,
    supplier_id: row.supplier_id,
    price: input.price,
    currency: input.currency,
    unit: input.unit,
    incoterm: input.incoterm,
    place: input.place,
    min_order: input.min_order,
    lead_time: input.lead_time,
    notes: input.notes,
    entered_by: admin.userId,
    entered_by_kind: "admin",
    entered_by_name: (admin.access.name || "Admin").slice(0, 254),
  });
  if (error) return dbFailure(error);
  refresh(row.supplier_id);
  return { ok: true };
}
