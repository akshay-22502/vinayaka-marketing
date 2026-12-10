import { describe, expect, it } from "vitest";
import { allowedPaths, allows, parseAccess, seesAllCountries } from "@/lib/admin/access";
import { describeDevice } from "@/lib/admin/login-log";
import { loginCodeEmail } from "@/lib/admin/login-code";
import { countriesText, parseCountries, parseSectionLevels, sectionFieldName } from "@/lib/admin/team";
import { mayOpen } from "@/lib/email/inbox-access";
import { buildContactIndex } from "@/lib/email/inbox";

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

describe("parseAccess", () => {
  it("reads a team member's levels and countries, dropping anything unknown", () => {
    const access = parseAccess("u1", { super: false, name: "Ravi", countries: ["AE"], sections: { buyers: 2, inbox: 1, nonsense: 2, quotes: 7 } });
    expect(access).toEqual({ userId: "u1", name: "Ravi", isSuper: false, countries: ["AE"], sections: { buyers: 2, inbox: 1 } });
    expect(allows(access, "buyers", "edit")).toBe(true);
    expect(allows(access, "inbox", "edit")).toBe(false);
    expect(allows(access, "settings", "view")).toBe(false);
    expect(seesAllCountries(access)).toBe(false);
  });

  it("gives a super admin everything and every country", () => {
    const access = parseAccess("u1", { super: true, name: "", countries: ["IN"], sections: {} });
    expect(allows(access, "settings", "edit")).toBe(true);
    expect(seesAllCountries(access)).toBe(true);
    expect(allowedPaths(access)).toContain("/admin/team");
  });

  it("allows nothing when the answer cannot be read", () => {
    const access = parseAccess("u1", null);
    expect(allowedPaths(access)).toEqual(["/admin"]);
  });

  it("puts only the allowed sections in the menu", () => {
    const access = parseAccess("u1", { super: false, sections: { buyers: 1, exports: 1 } });
    expect(allowedPaths(access)).toEqual(["/admin", "/admin/buyers"]);
  });
});

describe("parseSectionLevels", () => {
  it("leaves hidden sections out of a role", () => {
    const result = parseSectionLevels(form([[sectionFieldName("buyers"), "2"], [sectionFieldName("inbox"), "0"], [sectionFieldName("quotes"), "1"]]), false);
    expect(result).toEqual({ ok: true, levels: { buyers: 2, quotes: 1 } });
  });

  it("keeps a person's Hidden, and leaves As role out", () => {
    const result = parseSectionLevels(form([[sectionFieldName("buyers"), "role"], [sectionFieldName("inbox"), "0"]]), true);
    expect(result).toEqual({ ok: true, levels: { inbox: 0 } });
  });

  it("refuses a made-up level", () => {
    const result = parseSectionLevels(form([[sectionFieldName("buyers"), "9"]]), false);
    expect(result.ok).toBe(false);
  });
});

describe("parseCountries", () => {
  it("reads all countries as no limit", () => {
    expect(parseCountries(form([["country_mode", "all"], ["countries", "IN"]]))).toEqual({ ok: true, countries: null });
  });

  it("keeps known ticked countries once", () => {
    expect(parseCountries(form([["country_mode", "some"], ["countries", "AE"], ["countries", "CN"], ["countries", "AE"], ["countries", "XX"]]))).toEqual({
      ok: true,
      countries: ["AE", "CN"],
    });
  });

  it("needs at least one ticked country", () => {
    expect(parseCountries(form([["country_mode", "some"]])).ok).toBe(false);
  });

  it("writes them out", () => {
    expect(countriesText(["AE", "CN"])).toBe("UAE, China");
    expect(countriesText(null)).toBe("All countries");
  });
});

describe("loginCodeEmail", () => {
  const base = { code: "123456", minutes: 10, when: "9 Dec 2026, 4:00 pm", accountEmail: "ravi@example.com", ip: "1.2.3.4", device: "Chrome on Android" };

  it("names the team member in the subject and asks before passing the code on", () => {
    const email = loginCodeEmail({ ...base, name: "Ravi", roleName: "UAE sales", teamMember: true });
    expect(email.subject).toBe("123456: Ravi is signing in to the TerraTechBharat admin");
    expect(email.text).toContain("Team member: Ravi (UAE sales)");
    expect(email.text).toContain("Device: Chrome on Android");
    expect(email.text).toContain("do not send the code");
  });

  it("stays as before for the super admin's own sign-in", () => {
    const email = loginCodeEmail({ ...base, name: "", roleName: null, teamMember: false });
    expect(email.subject).toBe("123456 is your TerraTechBharat admin sign-in code");
  });

  it("escapes names in the HTML", () => {
    const email = loginCodeEmail({ ...base, name: "<b>x</b>", roleName: null, teamMember: true });
    expect(email.html).not.toContain("<b>x</b>");
  });
});

describe("describeDevice", () => {
  it("names common browsers and systems", () => {
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone/iPad");
    expect(describeDevice("")).toBe("");
  });
});

describe("inbox for people limited to some countries", () => {
  const contacts = buildContactIndex([{ kind: "buyer", id: "b1", name: "Gulf Roads", email: "sales@gulfroads.ae" }]);
  const limited = parseAccess("u1", { super: false, countries: ["AE"], sections: { inbox: 1 } });
  const everyone = parseAccess("u2", { super: false, countries: null, sections: { inbox: 1 } });
  const from = (address: string) => ({ from: { name: "", address }, to: [] });

  it("shows emails with their own contacts, also from a colleague at the same company", () => {
    expect(mayOpen(limited, "inbox", from("sales@gulfroads.ae"), contacts)).toBe(true);
    expect(mayOpen(limited, "inbox", from("ahmed@gulfroads.ae"), contacts)).toBe(true);
  });

  it("hides emails from anyone else", () => {
    expect(mayOpen(limited, "inbox", from("someone@gmail.com"), contacts)).toBe(false);
  });

  it("uses the recipients for sent emails", () => {
    expect(mayOpen(limited, "sent", { from: { name: "", address: "info@terratechbharat.com" }, to: [{ name: "", address: "sales@gulfroads.ae" }] }, contacts)).toBe(true);
  });

  it("shows every email to those who see every country", () => {
    expect(mayOpen(everyone, "inbox", from("someone@gmail.com"), contacts)).toBe(true);
  });
});
