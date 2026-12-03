import { describe, expect, it } from "vitest";
import {
  buildContactIndex,
  buildReplyHtml,
  buildReplyText,
  extractAddresses,
  framedEmailHtml,
  hasRemoteImages,
  matchContacts,
  pageRange,
  parseFolder,
  parsePage,
  parseUid,
  replyReferences,
  replySubject,
} from "@/lib/email/inbox";

describe("URL values", () => {
  it("reads folders, falling back to the inbox", () => {
    expect(parseFolder("sent")).toBe("sent");
    expect(parseFolder("spam")).toBe("spam");
    expect(parseFolder("trash")).toBe("inbox");
    expect(parseFolder(undefined)).toBe("inbox");
  });
  it("reads message numbers and pages", () => {
    expect(parseUid("42")).toBe(42);
    expect(parseUid("0")).toBeNull();
    expect(parseUid("4a")).toBeNull();
    expect(parseUid("12345678901")).toBeNull();
    expect(parsePage("3")).toBe(3);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("x")).toBe(1);
  });
});

describe("pageRange", () => {
  it("gives the newest messages first", () => {
    expect(pageRange(60, 1, 25)).toEqual({ from: 36, to: 60 });
    expect(pageRange(60, 2, 25)).toEqual({ from: 11, to: 35 });
    expect(pageRange(60, 3, 25)).toEqual({ from: 1, to: 10 });
    expect(pageRange(60, 4, 25)).toBeNull();
    expect(pageRange(0, 1, 25)).toBeNull();
  });
});

describe("extractAddresses", () => {
  it("finds every address in a free-text field, lower case, once", () => {
    expect(extractAddresses("Sales <Sales@Acme.com>, info@acme.com; sales@acme.com / mailto:ops@acme.co.in.")).toEqual([
      "sales@acme.com",
      "info@acme.com",
      "ops@acme.co.in",
    ]);
    expect(extractAddresses("")).toEqual([]);
    expect(extractAddresses(null)).toEqual([]);
  });
});

describe("matching senders to buyers and suppliers", () => {
  const index = buildContactIndex([
    { kind: "buyer", id: "b1", name: "Shree Infra", email: "rakesh@shreeinfra.com, accounts@shreeinfra.com", status: "contacted" },
    { kind: "buyer", id: "b2", name: "Gmail Buyer", email: "someone@gmail.com", status: "not_contacted" },
    { kind: "supplier", id: "s1", name: "Taian Modern", email: "sales@taianmodern.cn" },
  ]);

  it("matches an exact address first", () => {
    expect(matchContacts("Rakesh@ShreeInfra.com", index)).toEqual([
      { kind: "buyer", id: "b1", name: "Shree Infra", status: "contacted", match: "address" },
    ]);
    expect(matchContacts("sales@taianmodern.cn", index)[0]).toMatchObject({ kind: "supplier", id: "s1", match: "address" });
  });
  it("matches a colleague by company domain", () => {
    expect(matchContacts("ceo@shreeinfra.com", index)).toEqual([
      { kind: "buyer", id: "b1", name: "Shree Infra", status: "contacted", match: "domain" },
    ]);
  });
  it("never matches by a public mail domain", () => {
    expect(matchContacts("stranger@gmail.com", index)).toEqual([]);
    expect(matchContacts("someone@gmail.com", index)[0]).toMatchObject({ id: "b2", match: "address" });
  });
  it("is empty for unknown or missing addresses", () => {
    expect(matchContacts("x@unknown.com", index)).toEqual([]);
    expect(matchContacts(undefined, index)).toEqual([]);
  });
});

describe("replies", () => {
  it("adds Re: once", () => {
    expect(replySubject("Price for geogrid")).toBe("Re: Price for geogrid");
    expect(replySubject("RE: Price")).toBe("RE: Price");
    expect(replySubject("")).toBe("Re: (no subject)");
  });
  it("threads on the original's references and id", () => {
    expect(replyReferences("<c@x>", ["<a@x>", "<b@x>"])).toBe("<a@x> <b@x> <c@x>");
    expect(replyReferences("<c@x>", "<a@x> <c@x>")).toBe("<a@x> <c@x>");
    expect(replyReferences(null, undefined)).toBeUndefined();
    const long = Array.from({ length: 20 }, (_, i) => `<m${i}@x>`);
    const kept = replyReferences("<last@x>", long)!.split(" ");
    expect(kept).toHaveLength(12);
    expect(kept[0]).toBe("<m0@x>");
    expect(kept.at(-1)).toBe("<last@x>");
  });
  it("quotes the original under the reply", () => {
    expect(buildReplyText("Thanks!\n", "Rakesh wrote:", "Line 1\n\nLine 2")).toBe("Thanks!\n\nRakesh wrote:\n> Line 1\n>\n> Line 2\n");
  });
  it("escapes what was typed in the HTML part", () => {
    const html = buildReplyHtml("<b>hi</b>\nthere", "X wrote:", "a < b");
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;<br>there");
    expect(html).toContain("<blockquote");
    expect(html).toContain("a &lt; b");
  });
});

describe("showing a received email", () => {
  it("blocks pictures from other sites unless asked", () => {
    const blocked = framedEmailHtml('<p>Hi <img src="https://t.example/p.gif"></p>');
    expect(blocked).toContain("img-src data: cid:");
    expect(blocked).toContain('<base target="_blank">');
    expect(framedEmailHtml("<p>Hi</p>", true)).not.toContain("Content-Security-Policy");
  });
  it("adds its settings inside an existing head", () => {
    const html = framedEmailHtml("<html><head><title>x</title></head><body>Hi</body></html>");
    expect(html.indexOf("<base")).toBeGreaterThan(html.indexOf("<head>"));
    expect(html.indexOf("<base")).toBeLessThan(html.indexOf("<title>"));
  });
  it("spots remote pictures", () => {
    expect(hasRemoteImages('<img src="https://x/y.png">')).toBe(true);
    expect(hasRemoteImages('<div style="background:url(http://x/y.png)">')).toBe(true);
    expect(hasRemoteImages('<img src="data:image/png;base64,AA">')).toBe(false);
  });
});
