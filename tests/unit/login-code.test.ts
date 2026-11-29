import { describe, expect, it } from "vitest";
import { cleanCode, hashCode, maskEmail, newCode, sessionIdFromToken } from "@/lib/admin/login-code";

// The pure parts of the emailed sign-in code. Storing and checking codes is in tests/db/admin-security.test.ts.

describe("login codes", () => {
  it("are 6 digits", () => {
    for (let index = 0; index < 50; index += 1) expect(newCode()).toMatch(/^\d{6}$/);
  });

  it("are stored as a hash bound to the session", () => {
    const hash = hashCode("session-a", "123456");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("123456");
    expect(hashCode("session-b", "123456")).not.toBe(hash);
  });

  it("are read as typed, with spaces or a dash", () => {
    expect(cleanCode("123456")).toBe("123456");
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    expect(cleanCode("12345")).toBeNull();
    expect(cleanCode("12345a")).toBeNull();
    expect(cleanCode(null)).toBeNull();
  });
});

describe("sessionIdFromToken", () => {
  const token = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;

  it("reads the session id claim", () => {
    expect(sessionIdFromToken(token({ session_id: "6a1f9a52-1111-4a8b-9c1d-0123456789ab" }))).toBe("6a1f9a52-1111-4a8b-9c1d-0123456789ab");
  });

  it("gives null for anything else", () => {
    expect(sessionIdFromToken(undefined)).toBeNull();
    expect(sessionIdFromToken("not-a-jwt")).toBeNull();
    expect(sessionIdFromToken(token({}))).toBeNull();
    expect(sessionIdFromToken(token({ session_id: "x' or 1=1" }))).toBeNull();
  });
});

describe("maskEmail", () => {
  it("shows only the first two letters and the domain", () => {
    expect(maskEmail("akshay@example.com")).toBe("ak••••@example.com");
    expect(maskEmail("ab@example.com")).toBe("ab••@example.com");
  });
});
