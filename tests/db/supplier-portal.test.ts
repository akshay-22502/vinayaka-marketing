import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, createUser, serviceClient, signedInClient } from "./helpers";

// The supplier portal (migration 20261221000002): logins per supplier, the products a supplier
// offers, prices that are only ever added, the history, and who may read or write each of them.

const run = randomUUID().slice(0, 8);
const password = "Test-password-123";
const service = serviceClient();
const memberEmail = `supplier-member-${run}@example.test`;
const otherEmail = `supplier-other-${run}@example.test`;
const adminEmail = `supplier-admin-${run}@example.test`;
let memberUser: string;
let otherUser: string;
let adminUser: string;
const supplierIds: string[] = [];
const productIds: string[] = [];
let productId: string;

beforeAll(async () => {
  memberUser = await createUser(memberEmail, password, { admin: false });
  otherUser = await createUser(otherEmail, password, { admin: false });
  adminUser = await createUser(adminEmail, password, { admin: true });
  for (const label of ["a", "b"]) {
    const { data, error } = await service.from("suppliers").insert({ name: `Supplier portal test ${label} ${run}`, country: "China" }).select("id").single();
    if (error) throw new Error(error.message);
    supplierIds.push(data.id as string);
  }
  const product = await service.from("products").select("id, name").limit(1).single();
  if (product.error) throw new Error(product.error.message);
  productId = product.data.id as string;
  const members = await service.from("supplier_portal_members").insert([
    { supplier_id: supplierIds[0], email: memberEmail, user_id: memberUser },
    { supplier_id: supplierIds[1], email: otherEmail, user_id: otherUser },
  ]);
  if (members.error) throw new Error(members.error.message);
  for (const supplierId of supplierIds) {
    const { data, error } = await service
      .from("supplier_products")
      .insert({ supplier_id: supplierId, product_id: productId, product_name: product.data.name })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    productIds.push(data.id as string);
  }
});

afterAll(async () => {
  await service.from("suppliers").delete().in("id", supplierIds);
});

const rate = (index: number, price: number, extra: Record<string, unknown> = {}) => ({
  supplier_product_id: productIds[index],
  supplier_id: supplierIds[index],
  price,
  currency: "USD",
  unit: "sqm",
  entered_by_kind: "supplier",
  ...extra,
});

describe("supplier portal data", () => {
  it("a supplier's person sees only their own supplier's products and prices", async () => {
    expect((await service.from("supplier_rates").insert([rate(0, 1.1), rate(1, 2.2)])).error).toBeNull();
    const client = await signedInClient(memberEmail, password);
    expect((await client.rpc("supplier_my_ids")).data).toEqual([supplierIds[0]]);
    const products = await client.from("supplier_products").select("id");
    expect(products.data?.map((p) => p.id)).toEqual([productIds[0]]);
    const rates = await client.from("supplier_rates").select("price");
    expect(rates.data?.map((r) => Number(r.price))).toEqual([1.1]);
    const members = await client.from("supplier_portal_members").select("email");
    expect(members.data).toEqual([{ email: memberEmail }]);
    // Never another table: suppliers, buyers, the buyer portal.
    expect((await client.from("suppliers").select("id").in("id", supplierIds)).data ?? []).toEqual([]);
  });

  it("a supplier's person cannot write anything directly", async () => {
    const client = await signedInClient(memberEmail, password);
    expect((await client.from("supplier_rates").insert(rate(0, 9, { entered_by: memberUser }))).error).not.toBeNull();
    expect((await client.from("supplier_products").insert({ supplier_id: supplierIds[0], product_id: productId, product_name: "x" })).error).not.toBeNull();
    expect((await client.from("supplier_portal_events").insert({ supplier_id: supplierIds[0], action: "signed_in", actor_kind: "supplier" })).error).not.toBeNull();
    const changed = await client.from("supplier_products").update({ notes: "hacked" }).eq("id", productIds[0]).select("id");
    expect(changed.data ?? []).toEqual([]);
  });

  it("a product taken off the list disappears for the supplier, and removed logins see nothing", async () => {
    await service.from("supplier_products").update({ active: false }).eq("id", productIds[1]);
    const other = await signedInClient(otherEmail, password);
    expect((await other.from("supplier_products").select("id")).data).toEqual([]);
    await service.from("supplier_products").update({ active: true }).eq("id", productIds[1]);
    await service.from("supplier_portal_members").update({ status: "removed" }).eq("email", otherEmail);
    expect((await other.from("supplier_rates").select("id")).data).toEqual([]);
    expect((await other.rpc("supplier_my_ids")).data).toEqual([]);
    await service.from("supplier_portal_members").update({ status: "active" }).eq("email", otherEmail);
  });

  it("history can only be added to, never changed or deleted", async () => {
    const admin = await signedInClient(adminEmail, password);
    const added = await admin.from("supplier_rates").insert(rate(0, 1.2, { entered_by_kind: "admin", entered_by: adminUser })).select("id").single();
    expect(added.error).toBeNull();
    // Admins may not pretend to be the supplier.
    expect((await admin.from("supplier_rates").insert(rate(0, 1.3, { entered_by: adminUser }))).error).not.toBeNull();
    const changed = await admin.from("supplier_rates").update({ price: 5 }).eq("id", added.data!.id);
    expect(changed.error).not.toBeNull();
    const deleted = await admin.from("supplier_rates").delete().eq("id", added.data!.id);
    expect(deleted.error).not.toBeNull();
    const event = await admin
      .from("supplier_portal_events")
      .insert({ supplier_id: supplierIds[0], action: "product_added", actor_kind: "admin", actor: adminUser })
      .select("id")
      .single();
    expect(event.error).toBeNull();
    expect((await admin.from("supplier_portal_events").delete().eq("id", event.data!.id)).error).not.toBeNull();
  });

  it("the current price is the newest one", async () => {
    const admin = await signedInClient(adminEmail, password);
    await service.from("supplier_rates").insert(rate(1, 3.3));
    const current = await admin.from("supplier_current_rates").select("supplier_product_id, price").in("supplier_id", supplierIds);
    const byProduct = Object.fromEntries((current.data ?? []).map((r) => [r.supplier_product_id, Number(r.price)]));
    expect(byProduct[productIds[1]]).toBe(3.3);
  });

  it("a price must belong to its product's supplier", async () => {
    const { error } = await service.from("supplier_rates").insert({ ...rate(0, 1), supplier_id: supplierIds[1] });
    expect(error?.code).toBe("23514");
  });

  it("the same product and grade is on a supplier's list once", async () => {
    const { error } = await service.from("supplier_products").insert({ supplier_id: supplierIds[0], product_id: productId, product_name: "Again" });
    expect(error?.code).toBe("23505");
  });

  it("an admin account's email can never get a supplier login", async () => {
    const { error } = await service.from("supplier_portal_members").insert({ supplier_id: supplierIds[0], email: adminEmail });
    expect(error?.code).toBe("23514");
  });

  it("visitors see nothing", async () => {
    const anon = anonClient();
    for (const table of ["supplier_portal_members", "supplier_products", "supplier_rates", "supplier_portal_events", "supplier_current_rates"]) {
      expect((await anon.from(table).select("*")).data ?? []).toEqual([]);
    }
  });
});
