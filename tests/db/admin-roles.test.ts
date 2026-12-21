import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUser, serviceClient, signedInClient } from "./helpers";

// Team members (migration 20261210000201_admin_roles.sql): section levels from a role and a
// person's own, countries, turned-off accounts, and who may change the team. The database is the
// real guard, so these call it directly with each person's session.

const run = randomUUID().slice(0, 8);
const password = "Test-password-123";
const service = serviceClient();

let superAdmin: SupabaseClient;
let uaeSales: SupabaseClient; // role "Sales": buyers edit, quotations view; countries AE + CN
let viewer: SupabaseClient; // no role, own level: buyers view; all countries
let superId: string;
let uaeId: string;
let viewerId: string;
let roleId: string;
const buyers: Record<string, string> = {};
const suppliers: Record<string, string> = {};
const cleanup: Array<() => PromiseLike<unknown>> = [];

async function insert(table: string, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await service.from(table).insert(row).select("id").single();
  if (error) throw new Error(`insert into ${table} failed: ${error.message}`);
  cleanup.push(() => service.from(table).delete().eq("id", data.id));
  return data.id as string;
}

async function teamMember(email: string, row: Record<string, unknown>): Promise<string> {
  const id = await createUser(email, password, { admin: true });
  const { error } = await service.from("admins").update({ is_super: false, email, ...row }).eq("user_id", id);
  if (error) throw new Error(error.message);
  return id;
}

async function ids(client: SupabaseClient, table: string, column = "id"): Promise<string[]> {
  const { data, error } = await client.from(table).select(column);
  if (error) throw new Error(`${table}: ${error.message}`);
  return ((data ?? []) as unknown as Record<string, string>[]).map((row) => row[column]!);
}

beforeAll(async () => {
  superId = await createUser(`roles-super-${run}@example.test`, password, { admin: true });
  const role = await service.from("admin_roles").insert({ name: `Sales ${run}` }).select("id").single();
  if (role.error) throw new Error(role.error.message);
  roleId = role.data.id as string;
  cleanup.push(() => service.from("admin_roles").delete().eq("id", roleId));
  const levels = await service.from("admin_role_sections").insert([
    { role_id: roleId, section: "buyers", level: 2 },
    { role_id: roleId, section: "quotations", level: 1 },
    { role_id: roleId, section: "suppliers", level: 1 },
  ]);
  if (levels.error) throw new Error(levels.error.message);

  uaeId = await teamMember(`roles-uae-${run}@example.test`, { name: "UAE sales", role_id: roleId, countries: ["AE", "CN"] });
  viewerId = await teamMember(`roles-viewer-${run}@example.test`, { name: "Viewer", countries: null });
  const own = await service.from("admin_user_sections").insert({ user_id: viewerId, section: "buyers", level: 1 });
  if (own.error) throw new Error(own.error.message);

  superAdmin = await signedInClient(`roles-super-${run}@example.test`, password);
  uaeSales = await signedInClient(`roles-uae-${run}@example.test`, password);
  viewer = await signedInClient(`roles-viewer-${run}@example.test`, password);

  buyers.in = await insert("wholesale_buyers", { company: `India buyer ${run}`, country: "IN" });
  buyers.ae = await insert("wholesale_buyers", { company: `UAE buyer ${run}`, country: "AE" });
  suppliers.china = await insert("suppliers", { name: `China supplier ${run}`, country: "China" });
  suppliers.india = await insert("suppliers", { name: `India supplier ${run}`, country: "India" });
  await insert("people", { buyer_id: buyers.in, name: `India person ${run}` });
  await insert("people", { buyer_id: buyers.ae, name: `UAE person ${run}` });
});

afterAll(async () => {
  for (const step of cleanup.reverse()) await step();
  for (const id of [uaeId, viewerId, superId]) if (id) await service.auth.admin.deleteUser(id);
});

describe("admin_my_access", () => {
  it("gives a super admin everything and all countries", async () => {
    const { data } = await superAdmin.rpc("admin_my_access");
    expect(data).toMatchObject({ super: true, countries: null });
  });

  it("gives a team member their role's levels, their own over them, and their countries", async () => {
    const { data } = await uaeSales.rpc("admin_my_access");
    expect(data).toEqual({ super: false, name: "UAE sales", countries: ["AE", "CN"], sections: { buyers: 2, quotations: 1, suppliers: 1 } });

    // A person's own level wins over the role, and 0 hides what the role gives.
    await service.from("admin_user_sections").insert([
      { user_id: uaeId, section: "quotations", level: 2 },
      { user_id: uaeId, section: "suppliers", level: 0 },
    ]);
    const changed = await uaeSales.rpc("admin_my_access");
    expect(changed.data.sections).toEqual({ buyers: 2, quotations: 2 });
    await service.from("admin_user_sections").delete().eq("user_id", uaeId);
  });
});

describe("country rules", () => {
  it("shows a UAE team member only UAE buyers, and their people", async () => {
    const seen = await ids(uaeSales, "wholesale_buyers");
    expect(seen).toContain(buyers.ae);
    expect(seen).not.toContain(buyers.in);
    const people = await uaeSales.from("people").select("name").like("name", `%${run}`);
    expect(people.data?.map((row) => row.name)).toEqual([`UAE person ${run}`]);
  });

  it("scopes buyer email and call logs by the buyer's country", async () => {
    const india = await insert("wholesale_buyer_logs", { buyer_id: buyers.in, kind: "email", status: "sent" });
    const uae = await insert("wholesale_buyer_logs", { buyer_id: buyers.ae, kind: "email", status: "sent" });
    const seen = await ids(uaeSales, "wholesale_buyer_logs");
    expect(seen).toContain(uae);
    expect(seen).not.toContain(india);
  });

  it("matches supplier country names to codes", async () => {
    const seen = await ids(uaeSales, "suppliers");
    expect(seen).toContain(suppliers.china);
    expect(seen).not.toContain(suppliers.india);
  });

  it("shows everything to a person with all countries and to the super admin", async () => {
    for (const client of [viewer, superAdmin]) {
      const seen = await ids(client, "wholesale_buyers");
      expect(seen).toEqual(expect.arrayContaining([buyers.in, buyers.ae]));
    }
  });

  it("refuses a buyer in another country even with edit on Buyers", async () => {
    const india = await uaeSales.from("wholesale_buyers").update({ location: "x" }).eq("id", buyers.in).select("id");
    expect(india.data ?? []).toHaveLength(0);
    const added = await uaeSales.from("wholesale_buyers").insert({ company: `Sneaky ${run}`, country: "IN" });
    expect(added.error?.code).toBe("42501");
    const ok = await uaeSales.from("wholesale_buyers").insert({ company: `UAE new ${run}`, country: "AE" }).select("id").single();
    expect(ok.error).toBeNull();
    cleanup.push(() => service.from("wholesale_buyers").delete().eq("id", ok.data!.id));
  });
});

describe("section levels", () => {
  it("lets View read but not change", async () => {
    expect(await ids(viewer, "wholesale_buyers")).toContain(buyers.ae);
    const changed = await viewer.from("wholesale_buyers").update({ location: "x" }).eq("id", buyers.ae).select("id");
    expect(changed.data ?? []).toHaveLength(0);
  });

  it("hides a section's own tables from someone without it", async () => {
    const quoteRequest = await insert("quote_requests", {
      name: "Q",
      email: "q@example.test",
      phone: "1",
      country: "AE",
      products: [],
      message: "",
    });
    expect(await ids(viewer, "quote_requests")).not.toContain(quoteRequest);
    expect(await ids(superAdmin, "quote_requests")).toContain(quoteRequest);
  });

  it("refuses website edits without the section", async () => {
    const result = await uaeSales.from("ports").insert({ name: `Port ${run}`, country: "UAE", role: "both" });
    expect(result.error?.code).toBe("42501");
  });
});

describe("the team itself", () => {
  it("lets only a super admin read and change the team", async () => {
    expect(await ids(uaeSales, "admins", "user_id")).toEqual([uaeId]);
    const roleChange = await uaeSales.from("admin_roles").update({ name: "Hacked" }).eq("id", roleId).select("id");
    expect(roleChange.data ?? []).toHaveLength(0);
    const selfUpgrade = await uaeSales.from("admins").update({ countries: null }).eq("user_id", uaeId).select("user_id");
    expect(selfUpgrade.data ?? []).toHaveLength(0);
    const sections = await uaeSales.from("admin_user_sections").insert({ user_id: uaeId, section: "settings", level: 2 });
    expect(sections.error?.code).toBe("42501");
  });

  it("never lets anyone make or change a super admin through the API", async () => {
    const promote = await superAdmin.from("admins").update({ is_super: true }).eq("user_id", viewerId).select("user_id");
    expect(promote.error?.code ?? (promote.data?.length === 0 ? "none" : "changed")).not.toBe("changed");
    const demote = await superAdmin.from("admins").update({ active: false }).eq("user_id", superId).select("user_id");
    expect(demote.data ?? []).toHaveLength(0);
  });

  it("lets a super admin change a team member", async () => {
    const changed = await superAdmin.from("admins").update({ name: "Viewer 2" }).eq("user_id", viewerId).select("user_id");
    expect(changed.data).toHaveLength(1);
  });

  it("stops a turned-off team member at once", async () => {
    await service.from("admins").update({ active: false }).eq("user_id", viewerId);
    expect((await viewer.rpc("is_admin")).data).toBe(false);
    expect((await viewer.rpc("is_admin_account")).data).toBe(false);
    expect(await ids(viewer, "wholesale_buyers")).toEqual([]);
    await service.from("admins").update({ active: true }).eq("user_id", viewerId);
  });

  it("keeps the sign-in log for super admins", async () => {
    await service.from("admin_login_log").insert({ user_id: uaeId, email: "x", name: "UAE sales", event: "code_ok" });
    expect((await superAdmin.from("admin_login_log").select("id").eq("user_id", uaeId)).data?.length).toBeGreaterThan(0);
    expect((await uaeSales.from("admin_login_log").select("id")).data ?? []).toHaveLength(0);
    const forged = await uaeSales.from("admin_login_log").insert({ email: "x", event: "code_ok" });
    expect(forged.error).not.toBeNull();
  });
});

describe("price tracker (20261221000001_price_tracker.sql)", () => {
  it("is a section of its own: Quote maker users read rates, only Price tracker editors change them", async () => {
    const rate = { product_name: `Geogrid ${run}`, grade: "BX3030", price: 61, currency: "INR", incoterm: "FOB", place: "Mundra" };
    const added = await superAdmin.from("price_rates").insert(rate).select("id").single();
    expect(added.error).toBeNull();
    cleanup.push(() => service.from("price_rates").delete().eq("id", added.data!.id));

    // uaeSales has Quote maker (view): reads, cannot add or change.
    expect(await ids(uaeSales, "price_rates")).toContain(added.data!.id);
    expect((await uaeSales.from("price_rates").insert(rate)).error).not.toBeNull();
    const changed = await uaeSales.from("price_rates").update({ price: 1 }).eq("id", added.data!.id).select();
    expect(changed.data ?? []).toEqual([]);

    // viewer has only Buyers: sees nothing.
    expect(await ids(viewer, "price_rates")).not.toContain(added.data!.id);

    // Given Price tracker (edit), the viewer can add a rate.
    const level = await service.from("admin_user_sections").insert({ user_id: viewerId, section: "prices", level: 2 });
    expect(level.error).toBeNull();
    const own = await viewer.from("price_rates").insert({ ...rate, price: 62 }).select("id").single();
    expect(own.error).toBeNull();
    cleanup.push(() => service.from("price_rates").delete().eq("id", own.data!.id));
    await service.from("admin_user_sections").delete().eq("user_id", viewerId).eq("section", "prices");
  });

  it("refuses a price of 0, an unknown currency or unit", async () => {
    const bad = async (row: Record<string, unknown>) =>
      (await service.from("price_rates").insert({ product_name: "x", price: 1, currency: "INR", ...row })).error?.code;
    expect(await bad({ price: 0 })).toBe("23514");
    expect(await bad({ currency: "GBP" })).toBe("23514");
    expect(await bad({ unit: "bag" })).toBe("23514");
  });
});
