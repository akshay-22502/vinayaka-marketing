import { describe, expect, it } from "vitest";
import { buildBounceIndex, collectBounces, looksLikeBounce, parseBounce, type BounceRecord } from "@/lib/email/bounces";

const OWN = ["info@terratechbharat.com"];

const POSTFIX_REPORT = `Reporting-MTA: dns; mx1.hostinger.com
X-Postfix-Queue-ID: 4F1
Arrival-Date: Tue, 15 Dec 2026 06:52:10 +0000

Final-Recipient: rfc822; Ravi@AcmeRoads.in
Original-Recipient: rfc822;ravi@acmeroads.in
Action: failed
Status: 5.1.1
Remote-MTA: dns; mx.acmeroads.in
Diagnostic-Code: smtp; 550 5.1.1 <ravi@acmeroads.in>: Recipient address rejected:
    User unknown in virtual mailbox table

Final-Recipient: rfc822; full@example.org
Action: failed
Status: 4.2.2
Diagnostic-Code: smtp; 452 4.2.2 Mailbox full

Final-Recipient: rfc822; ok@example.org
Action: delayed
Status: 4.4.1
`;

describe("looksLikeBounce", () => {
  it("accepts mail-system senders and failure subjects", () => {
    expect(looksLikeBounce("MAILER-DAEMON@mx1.hostinger.com", "Undelivered Mail Returned to Sender")).toBe(true);
    expect(looksLikeBounce("postmaster@outlook.com", "anything")).toBe(true);
    expect(looksLikeBounce("noreply@x.com", "Delivery Status Notification (Failure)")).toBe(true);
    expect(looksLikeBounce("noreply@x.com", "Mail delivery failed: returning message to sender")).toBe(true);
  });

  it("ignores ordinary emails, auto-replies and delay warnings", () => {
    expect(looksLikeBounce("ravi@acmeroads.in", "Re: Company profile")).toBe(false);
    expect(looksLikeBounce("ravi@acmeroads.in", "Out of office until Monday")).toBe(false);
    expect(looksLikeBounce("noreply@google.com", "Delivery Status Notification (Delay)")).toBe(false);
  });
});

describe("parseBounce", () => {
  it("reads a Postfix report: failed recipients only, permanent or temporary", () => {
    const failures = parseBounce(
      { from: "MAILER-DAEMON@mx1.hostinger.com", subject: "Undelivered Mail Returned to Sender", text: "ignored", report: POSTFIX_REPORT },
      OWN,
    );
    expect(failures).toEqual([
      { address: "ravi@acmeroads.in", reason: "550 5.1.1 <ravi@acmeroads.in>: Recipient address rejected: User unknown in virtual mailbox table", permanent: true },
      { address: "full@example.org", reason: "452 4.2.2 Mailbox full", permanent: false },
    ]);
  });

  it("falls back to X-Failed-Recipients and the server reply in the text", () => {
    const failures = parseBounce({
      from: "mailer-daemon@googlemail.com",
      subject: "Delivery Status Notification (Failure)",
      text: "Address not found\n\nThe response from the remote server was:\n550 5.1.1 The email account that you tried to reach does not exist.",
      failedRecipients: "gone@acme.com",
    });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ address: "gone@acme.com", permanent: true });
    expect(failures[0]?.reason).toContain("550 5.1.1");
  });

  it("reads Exchange and Postfix text notices with no report", () => {
    const exchange = parseBounce({
      from: "postmaster@acme.onmicrosoft.com",
      subject: "Undeliverable: Company profile",
      text: "Delivery has failed to these recipients or groups:\n\nsales@acme.com\nThe email address you entered couldn't be found.",
    });
    expect(exchange.map((entry) => entry.address)).toEqual(["sales@acme.com"]);

    const postfix = parseBounce({
      from: "MAILER-DAEMON@mx.hostinger.com",
      subject: "Undelivered Mail Returned to Sender",
      text: "<buyer@old.co>: host mx.old.co[1.2.3.4] said: 550 5.1.1 <buyer@old.co>: Recipient address rejected: User unknown (in reply to RCPT TO command)",
    });
    expect(postfix.map((entry) => entry.address)).toEqual(["buyer@old.co"]);
    expect(postfix[0]?.permanent).toBe(true);
  });

  it("never reports our own address, and returns nothing for ordinary mail", () => {
    expect(
      parseBounce({ from: "MAILER-DAEMON@x.com", subject: "Undelivered Mail Returned to Sender", text: "", failedRecipients: "info@terratechbharat.com" }, OWN),
    ).toEqual([]);
    expect(parseBounce({ from: "ravi@acmeroads.in", subject: "Re: Company profile", text: "<a@b.com>: host x said: 550" })).toEqual([]);
  });
});

describe("collectBounces", () => {
  const records: BounceRecord[] = [
    { kind: "buyer", id: "b1", company: "Acme Roads", via: "company", email: "ravi@acmeroads.in, sales@acmeroads.in" },
    { kind: "buyer", id: "b1", company: "Acme Roads", via: "person", person: "Mr. Ravi Shah", email: "ravi.shah@acmeroads.in" },
    { kind: "supplier", id: "s1", company: "Geo Maker", via: "company", email: "info@geomaker.cn" },
  ];
  const index = buildBounceIndex(records);

  it("matches exact addresses on company fields and people, not whole domains", () => {
    expect(index.get("sales@acmeroads.in")?.[0]).toMatchObject({ kind: "buyer", id: "b1", via: "company" });
    expect(index.get("ravi.shah@acmeroads.in")?.[0]).toMatchObject({ via: "person", person: "Mr. Ravi Shah" });
    expect(index.get("someone@acmeroads.in")).toBeUndefined();
  });

  it("keeps one row per address (newest notice) and can hide unknown addresses", () => {
    const messages = [
      { uid: 1, date: "2026-12-15T07:00:00Z", subject: "a", failures: [{ address: "sales@acmeroads.in", reason: "old", permanent: true }] },
      { uid: 2, date: "2026-12-15T09:00:00Z", subject: "b", failures: [{ address: "sales@acmeroads.in", reason: "new", permanent: true }, { address: "x@nowhere.com", reason: "r", permanent: true }] },
    ];
    const rows = collectBounces(messages, index);
    expect(rows.map((row) => [row.address, row.reason, row.uid])).toEqual([
      ["sales@acmeroads.in", "new", 2],
      ["x@nowhere.com", "r", 2],
    ]);
    expect(collectBounces(messages, index, true).map((row) => row.address)).toEqual(["sales@acmeroads.in"]);
  });

  it("falls back to the company domain when a notice names a forwarded address", () => {
    const messages = [{ uid: 3, date: "2026-12-15T09:00:00Z", subject: "b", failures: [{ address: "itfnecatraining@acmeroads.in", reason: "No such mailbox", permanent: true }, { address: "someone@gmail.com", reason: "r", permanent: true }] }];
    const rows = collectBounces(messages, index);
    expect(rows[1].targets).toEqual([]);
    expect(rows[0].targets[0]).toMatchObject({ kind: "buyer", id: "b1" });
  });
});

describe("parseBounce (rzone failure report)", () => {
  it("reads 'MAIL DELIVERY FAILURE REPORT' notices", () => {
    const text = `*** MAIL DELIVERY FAILURE REPORT ***

Subject: TerraTechBharat company profile for Dantata & Sawoe Construction Company
From: info@terratechbharat.com

Mail delivery to the following recipient has finally failed:

itfnecatraining@dantata-sawoe.com
   Last reason: 550 5.1.2
   Explanation: host smtpin.rzone.de said: No such mailbox [MSG0031]

   Transcript of session:
   >>> RCPT TO:<itfnecatraining@dantata-sawoe.com>
   <<< 550 5.1.2 No such mailbox [MSG0031]`;
    const failures = parseBounce({ from: "mailer-daemon@smtp.rzone.de", subject: "Mail delivery failed", text }, OWN);
    expect(failures.map((f) => f.address)).toEqual(["itfnecatraining@dantata-sawoe.com"]);
    expect(failures[0].permanent).toBe(true);
  });
});
