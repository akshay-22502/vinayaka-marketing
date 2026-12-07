import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, createUser, serviceClient, signedInClient } from "./helpers";

// The buyer portal's first step (migration 20261209000001): portal_members and its row level
// security, portal_my_buyer_ids(), the sign-in code functions and the "no admin emails" rule.

const run = randomUUID().slice(0, 8);
const password = "Test-password-123";
const service = serviceClient();
const memberEmail = `portal-member-${run}@example.test`;
const otherEmail = `portal-other-${run}@example.test`;
const adminEmail = `portal-admin-${run}@example.test`;
let memberId: string;
let otherId: string;
const buyerIds: string[] = [];

const hash = (email: string, code: string) => createHash("sha256").update(`portal:${email}:${code}`).digest("hex");

beforeAll(async () => {
  memberId = await createUser(memberEmail, password, { admin: false });
  otherId = await createUser(otherEmail, password, { admin: false });
  await createUser(adminEmail, password, { admin: true });
  for (const label of ["a", "b"]) {
    const { data, error } = await service.from("wholesale_buyers").insert({ company: `Portal test ${label} ${run}`, country: "IN" }).select("id").single();
    if (error) throw new Error(error.message);
    buyerIds.push(data.id as string);
  }
  const { error } = await service.from("portal_members").insert([
    { buyer_id: buyerIds[0], email: memberEmail, user_id: memberId, role: "owner" },
    { buyer_id: buyerIds[1], email: otherEmail, user_id: otherId, role: "buyer" },
  ]);
  if (error) throw new Error(error.message);
});

afterAll(async () => {
  await service.from("wholesale_buyers").delete().in("id", buyerIds);
  await service.from("portal_login_codes").delete().in("email", [memberEmail, otherEmail]);
});

describe("portal_members", () => {
  it("a member sees only their own companies' members and companies", async () => {
    const colleague = `portal-colleague-${run}@example.test`;
    await service.from("portal_members").insert({ buyer_id: buyerIds[0], email: colleague, role: "viewer" });
    const client = await signedInClient(memberEmail, password);
    const rows = await client.from("portal_members").select("buyer_id, email").order("email");
    expect(rows.error).toBeNull();
    expect(rows.data).toEqual([
      { buyer_id: buyerIds[0], email: colleague },
      { buyer_id: buyerIds[0], email: memberEmail },
    ]);
    await service.from("portal_members").delete().eq("email", colleague);
    const ids = await client.rpc("portal_my_buyer_ids");
    expect(ids.data).toEqual([buyerIds[0]]);
  });

  it("a member cannot read the company table, add access or change their role", async () => {
    const client = await signedInClient(memberEmail, password);
    const buyers = await client.from("wholesale_buyers").select("id").in("id", buyerIds);
    expect(buyers.data ?? []).toEqual([]);
    const added = await client.from("portal_members").insert({ buyer_id: buyerIds[1], email: memberEmail, user_id: memberId });
    expect(added.error).not.toBeNull();
    const promoted = await client.from("portal_members").update({ role: "viewer" }).eq("user_id", memberId).select("id");
    expect(promoted.data ?? []).toEqual([]);
  });

  it("removed access is gone at once", async () => {
    await service.from("portal_members").update({ status: "removed" }).eq("email", otherEmail);
    const client = await signedInClient(otherEmail, password);
    expect((await client.from("portal_members").select("id")).data).toEqual([]);
    expect((await client.rpc("portal_my_buyer_ids")).data).toEqual([]);
  });

  it("visitors see nothing", async () => {
    const rows = await anonClient().from("portal_members").select("id");
    expect(rows.data ?? []).toEqual([]);
  });

  it("an admin account's email can never get portal access", async () => {
    const { error } = await service.from("portal_members").insert({ buyer_id: buyerIds[0], email: adminEmail });
    expect(error?.code).toBe("23514");
  });

  it("the email must be stored trimmed and in lower case", async () => {
    const { error } = await service.from("portal_members").insert({ buyer_id: buyerIds[0], email: `Upper-${run}@Example.test` });
    expect(error).not.toBeNull();
  });
});

describe("portal sign-in codes", () => {
  it("accept the latest code once, and count wrong tries", async () => {
    const make = (code: string) => service.rpc("create_portal_login_code", { p_email: memberEmail, p_code_hash: hash(memberEmail, code), p_ttl_seconds: 600 });
    const check = async (code: string) => (await service.rpc("verify_portal_login_code", { p_email: memberEmail, p_code_hash: hash(memberEmail, code) })).data;
    await make("111111");
    await make("222222");
    expect(await check("111111")).toBe("wrong");
    expect(await check("222222")).toBe("ok");
    expect(await check("222222")).toBe("expired");

    await make("333333");
    for (let i = 0; i < 4; i++) expect(await check("000000")).toBe("wrong");
    expect(await check("000000")).toBe("too_many");
    expect(await check("333333")).toBe("too_many");
  });

  it("cannot be read or called by signed-in users or visitors", async () => {
    const client = await signedInClient(memberEmail, password);
    for (const caller of [client, anonClient()]) {
      expect((await caller.from("portal_login_codes").select("id")).data ?? []).toEqual([]);
      expect((await caller.rpc("verify_portal_login_code", { p_email: memberEmail, p_code_hash: "x" })).error).not.toBeNull();
      expect((await caller.rpc("create_portal_login_code", { p_email: memberEmail, p_code_hash: "x", p_ttl_seconds: 60 })).error).not.toBeNull();
      expect((await caller.rpc("portal_auth_user_id", { p_email: memberEmail })).error).not.toBeNull();
    }
  });

  it("portal_auth_user_id finds the account for the server", async () => {
    const { data } = await service.rpc("portal_auth_user_id", { p_email: ` ${memberEmail.toUpperCase()} ` });
    expect(data).toBe(memberId);
  });
});

describe("buyer_delivery_locations", () => {
  it("members read their own company's locations only, and cannot write them", async () => {
    const port = await service.from("ports").select("id, name").limit(1).single();
    const seed: Record<string, unknown>[] = [
      { buyer_id: buyerIds[0], kind: "port", port_id: port.data!.id, name: port.data!.name, is_default: true },
      { buyer_id: buyerIds[1], kind: "site", name: "Other site", address: "Somewhere" },
    ];
    for (const row of seed) {
      expect((await service.from("buyer_delivery_locations").insert(row)).error).toBeNull();
    }

    const client = await signedInClient(memberEmail, password);
    const rows = await client.from("buyer_delivery_locations").select("buyer_id, name");
    expect(rows.data).toEqual([{ buyer_id: buyerIds[0], name: port.data!.name }]);
    const added = await client.from("buyer_delivery_locations").insert({ buyer_id: buyerIds[0], kind: "site", name: "Mine", address: "x" });
    expect(added.error).not.toBeNull();
    const changed = await client.from("buyer_delivery_locations").update({ name: "Changed" }).eq("buyer_id", buyerIds[0]).select("id");
    expect(changed.data ?? []).toEqual([]);
    expect((await anonClient().from("buyer_delivery_locations").select("id")).data ?? []).toEqual([]);
  });

  it("allows one default per company, and a port location needs its port", async () => {
    const second = await service.from("buyer_delivery_locations").insert({ buyer_id: buyerIds[0], kind: "site", name: "Site 2", address: "x", is_default: true });
    expect(second.error?.code).toBe("23505");
    const noPort = await service.from("buyer_delivery_locations").insert({ buyer_id: buyerIds[0], kind: "port", name: "No port" });
    expect(noPort.error?.code).toBe("23514");
  });
});

describe("sales_quotations", () => {
  it("stay closed to portal members (the portal reads them through the server)", async () => {
    const quote = await service.from("sales_quotations").insert({ buyer_id: buyerIds[0], company: "Portal test", payment_terms: "100% advance", status: "sent" }).select("id").single();
    expect(quote.error).toBeNull();
    const client = await signedInClient(memberEmail, password);
    expect((await client.from("sales_quotations").select("id").eq("buyer_id", buyerIds[0])).data ?? []).toEqual([]);
    const changed = await client.from("sales_quotations").update({ status: "accepted" }).eq("id", quote.data!.id).select("id");
    expect(changed.data ?? []).toEqual([]);
    await service.from("sales_quotations").delete().eq("id", quote.data!.id);
  });
});

describe("quote_requests from the portal", () => {
  it("keep the company and earlier quotation, and stay closed to portal members", async () => {
    const quote = await service.from("sales_quotations").insert({ buyer_id: buyerIds[0], company: "Portal test", payment_terms: "100% advance", status: "sent" }).select("id").single();
    const request = await service
      .from("quote_requests")
      .insert({ name: "Member", email: memberEmail, phone: "", country: "IN", message: "Again please", source: "buyer portal", buyer_id: buyerIds[0], requested_by: memberEmail, from_quotation_id: quote.data!.id })
      .select("id")
      .single();
    expect(request.error).toBeNull();
    const client = await signedInClient(memberEmail, password);
    expect((await client.from("quote_requests").select("id").eq("buyer_id", buyerIds[0])).data ?? []).toEqual([]);
    const added = await client.from("quote_requests").insert({ name: "x", email: memberEmail, phone: "", country: "IN", message: "xx", buyer_id: buyerIds[0] });
    expect(added.error).not.toBeNull();

    // Deleting the quotation keeps the request.
    await service.from("sales_quotations").delete().eq("id", quote.data!.id);
    const kept = await service.from("quote_requests").select("from_quotation_id").eq("id", request.data!.id).single();
    expect(kept.data?.from_quotation_id).toBeNull();
    await service.from("quote_requests").delete().eq("id", request.data!.id);
  });
});
