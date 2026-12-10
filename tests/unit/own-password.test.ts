import { describe, expect, it } from "vitest";
import { parseForm } from "@/lib/admin/schemas";
import { MISMATCH_MESSAGE, SAME_AS_CURRENT_MESSAGE, ownPasswordSchema } from "@/lib/admin/own-password";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("ownPasswordSchema", () => {
  it("accepts a new password typed twice", () => {
    const parsed = parseForm(ownPasswordSchema, form({ current_password: "old-pass-123", new_password: "new-pass-4567", confirm_password: "new-pass-4567" }));
    expect(parsed).toEqual({ ok: true, data: { current_password: "old-pass-123", new_password: "new-pass-4567", confirm_password: "new-pass-4567" } });
  });

  it("asks for every field", () => {
    const parsed = parseForm(ownPasswordSchema, form({}));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(Object.keys(parsed.errors).sort()).toEqual(["confirm_password", "current_password", "new_password"]);
  });

  it("refuses a short new password", () => {
    const parsed = parseForm(ownPasswordSchema, form({ current_password: "x", new_password: "short", confirm_password: "short" }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.new_password).toMatch(/at least 10/);
  });

  it("refuses two different new passwords", () => {
    const parsed = parseForm(ownPasswordSchema, form({ current_password: "x", new_password: "new-pass-4567", confirm_password: "new-pass-4568" }));
    expect(parsed).toEqual({ ok: false, errors: { confirm_password: MISMATCH_MESSAGE } });
  });

  it("refuses the current password as the new one", () => {
    const parsed = parseForm(ownPasswordSchema, form({ current_password: "same-pass-123", new_password: "same-pass-123", confirm_password: "same-pass-123" }));
    expect(parsed).toEqual({ ok: false, errors: { new_password: SAME_AS_CURRENT_MESSAGE } });
  });
});
