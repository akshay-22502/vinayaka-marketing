import { describe, expect, it } from "vitest";
import { parseInput } from "@/lib/admin/schemas";
import { PORTAL_QUOTE_COLUMNS, canAnswerQuote, portalQuoteState, quoteAnswerSchema } from "@/lib/portal/quotes";

const TODAY = "2026-12-09";

describe("portal quotations", () => {
  it("never reads the private notes", () => {
    expect(PORTAL_QUOTE_COLUMNS.split(",").map((c) => c.trim())).not.toContain("notes");
  });

  it("shows the state the buyer cares about", () => {
    expect(portalQuoteState({ status: "accepted", valid_until: "2026-12-01", buyer_response: "accepted" }, TODAY).label).toBe("Accepted");
    expect(portalQuoteState({ status: "sent", valid_until: "2026-12-20", buyer_response: "changes_requested" }, TODAY).label).toBe("Changes asked");
    expect(portalQuoteState({ status: "sent", valid_until: "2026-12-08", buyer_response: null }, TODAY).label).toBe("Expired");
    expect(portalQuoteState({ status: "sent", valid_until: TODAY, buyer_response: null }, TODAY).label).toBe("Waiting for your answer");
  });

  it("can be answered while sent and valid", () => {
    expect(canAnswerQuote({ status: "sent", valid_until: TODAY }, TODAY)).toBe(true);
    expect(canAnswerQuote({ status: "sent", valid_until: null }, TODAY)).toBe(true);
    expect(canAnswerQuote({ status: "sent", valid_until: "2026-12-08" }, TODAY)).toBe(false);
    expect(canAnswerQuote({ status: "accepted", valid_until: TODAY }, TODAY)).toBe(false);
  });

  it("asking for changes needs a comment; accepting does not", () => {
    expect(parseInput(quoteAnswerSchema, { answer: "accept" }).ok).toBe(true);
    const bad = parseInput(quoteAnswerSchema, { answer: "changes", comment: "  " });
    expect(bad.ok).toBe(false);
    expect(parseInput(quoteAnswerSchema, { answer: "changes", comment: "Make it 20,000 m²" }).ok).toBe(true);
    expect(parseInput(quoteAnswerSchema, { answer: "reject" }).ok).toBe(false);
  });
});
