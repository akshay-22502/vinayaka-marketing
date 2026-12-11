import { describe, expect, it } from "vitest";
import {
  buyerLogSchema,
  campaignEmailStatus,
  happenedAt,
  logFilterSummary,
  logStatusLabel,
  parseBuyerTab,
  parseLogFilter,
  todayIst,
} from "@/lib/admin/buyer-logs";
import { parseInput } from "@/lib/admin/schemas";

describe("buyer logs", () => {
  it("knows each log's own statuses", () => {
    expect(logStatusLabel("email", "replied")).toBe("Replied");
    expect(logStatusLabel("email", "answered")).toBeNull();
    expect(logStatusLabel("call", "call_back")).toBe("Call back");
    expect(logStatusLabel("campaign", "unsubscribed")).toBe("Unsubscribed");
    expect(logStatusLabel("campaign", null)).toBeNull();
  });

  it("reads the log filters, and refuses another log's status", () => {
    expect(parseLogFilter("call", "no_answer")).toBe("no_answer");
    expect(parseLogFilter("call", "sent")).toBe("");
    expect(parseLogFilter("email", ["none"])).toBe("none");
    expect(parseLogFilter("campaign", "any")).toBe("any");
    expect(parseLogFilter("campaign", "x'); drop")).toBe("");
    expect(logFilterSummary("call", "none")).toBe("Not called yet");
    expect(logFilterSummary("campaign", "clicked")).toBe("Clicked");
  });

  it("opens the tab asked for, and Calls for the old Log a call link", () => {
    expect(parseBuyerTab("campaigns")).toBe("campaigns");
    expect(parseBuyerTab(undefined, "call")).toBe("calls");
    expect(parseBuyerTab("nope")).toBe("company");
  });

  it("a campaign email is as far as it got", () => {
    expect(campaignEmailStatus({})).toBe("sent");
    expect(campaignEmailStatus({ opened_at: "t" })).toBe("opened");
    expect(campaignEmailStatus({ opened_at: "t", clicked_at: "t" })).toBe("clicked");
    expect(campaignEmailStatus({ opened_at: "t", replied_at: "t" })).toBe("replied");
  });

  it("dates an entry now when it is today in India, else noon IST that day", () => {
    const now = new Date("2026-12-09T20:00:00Z"); // 10 Dec, 01:30 IST
    expect(todayIst(now)).toBe("2026-12-10");
    expect(happenedAt("2026-12-10", now)).toBe(now.toISOString());
    expect(happenedAt("2026-12-08", now)).toBe("2026-12-08T06:30:00.000Z");
  });

  it("a call needs what happened and phone or WhatsApp", () => {
    expect(parseInput(buyerLogSchema, { kind: "call", status: "", channel: "", body: "", date: "", followUpOn: "" })).toEqual({
      ok: false,
      errors: { status: "Choose what happened", channel: "Choose phone or WhatsApp" },
    });
    const parsed = parseInput(buyerLogSchema, { kind: "call", status: "call_back", channel: "whatsapp", body: " Busy ", date: "2026-12-01", followUpOn: "2026-12-12" });
    expect(parsed).toEqual({
      ok: true,
      data: { kind: "call", status: "call_back", channel: "whatsapp", body: "Busy", follow_up_on: "2026-12-12", happened_at: "2026-12-01T06:30:00.000Z" },
    });
  });

  it("an email has no channel and only email statuses", () => {
    const parsed = parseInput(buyerLogSchema, { kind: "email", status: "replied", channel: "phone", body: "", date: "", followUpOn: "" });
    expect(parsed.ok && parsed.data.channel).toBeNull();
    expect(parseInput(buyerLogSchema, { kind: "email", status: "answered", channel: "", body: "", date: "", followUpOn: "" }).ok).toBe(false);
    expect(parseInput(buyerLogSchema, { kind: "fax", status: "sent" }).ok).toBe(false);
    expect(parseInput(buyerLogSchema, { kind: "email", status: "sent", date: "2099-01-01" }).ok).toBe(false);
    expect(parseInput(buyerLogSchema, { kind: "email", status: "sent", date: "12/01/2026" }).ok).toBe(false);
  });
});
