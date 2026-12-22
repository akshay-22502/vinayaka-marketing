import { describe, expect, it } from "vitest";
import { parseForm } from "@/lib/admin/schemas";
import { memberSchema } from "@/lib/admin/team";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("team member code email", () => {
  it("keeps a valid address, trimmed and lower-cased", () => {
    const parsed = parseForm(memberSchema, form({ name: "Ravi", role_id: "", code_email: "  Ravi@Example.COM " }));
    expect(parsed.ok && parsed.data.code_email).toBe("ravi@example.com");
  });

  it("is blank when left empty or missing (codes go to the main address)", () => {
    const empty = parseForm(memberSchema, form({ name: "Ravi", role_id: "", code_email: "  " }));
    expect(empty.ok && empty.data.code_email).toBe("");
    const missing = parseForm(memberSchema, form({ name: "Ravi", role_id: "" }));
    expect(missing.ok && missing.data.code_email).toBe("");
  });

  it("refuses something that is not an email", () => {
    const parsed = parseForm(memberSchema, form({ name: "Ravi", role_id: "", code_email: "ravi at example" }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.code_email).toBe("Enter a valid email address, or leave it blank");
  });
});
