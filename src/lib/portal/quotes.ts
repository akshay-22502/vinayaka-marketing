import { z } from "zod";
import { paragraphs } from "@/lib/admin/schemas";

// Quotations in the buyer portal. Plain module, shared by pages, actions and tests.

/** The statuses a buyer can see. Drafts and lost quotations stay in the admin panel. */
export const PORTAL_QUOTE_STATUSES = ["sent", "accepted"] as const;

/** The columns the portal reads: everything printed on the PDF, never the private notes. */
export const PORTAL_QUOTE_COLUMNS =
  "id, quote_number, quote_date, valid_until, status, buyer_id, company, contact_person, address, currency, tax_percent, payment_terms, incoterm, " +
  "port_of_loading, port_of_discharge, delivery_terms, production_time, delivery_time, terms, sent_at, buyer_response, buyer_response_at, buyer_response_by, buyer_comment";

export type BuyerResponse = "accepted" | "changes_requested";

export type PortalQuoteRow = {
  id: string;
  quote_number: string;
  quote_date: string;
  valid_until: string | null;
  status: "sent" | "accepted";
  buyer_id: string;
  company: string;
  contact_person: string;
  address: string;
  currency: string;
  tax_percent: number | string | null;
  payment_terms: string;
  incoterm: string | null;
  port_of_loading: string;
  port_of_discharge: string;
  delivery_terms: string;
  production_time: string;
  delivery_time: string;
  terms: string;
  sent_at: string | null;
  buyer_response: BuyerResponse | null;
  buyer_response_at: string | null;
  buyer_response_by: string;
  buyer_comment: string;
};

/** What the buyer sees as the quotation's state. */
export function portalQuoteState(
  quote: Pick<PortalQuoteRow, "status" | "valid_until" | "buyer_response">,
  today: string,
): { label: string; tone: "open" | "done" | "waiting" | "expired" } {
  if (quote.status === "accepted") return { label: "Accepted", tone: "done" };
  if (quote.buyer_response === "changes_requested") return { label: "Changes asked", tone: "waiting" };
  if (quote.valid_until && quote.valid_until < today) return { label: "Expired", tone: "expired" };
  return { label: "Waiting for your answer", tone: "open" };
}

/** Whether the buyer may still answer: sent, not answered yet (or changes asked), and not expired. */
export function canAnswerQuote(quote: Pick<PortalQuoteRow, "status" | "valid_until">, today: string): boolean {
  return quote.status === "sent" && !(quote.valid_until && quote.valid_until < today);
}

export const quoteAnswerSchema = z
  .object({
    answer: z.enum(["accept", "changes"], { message: "Choose an answer" }),
    comment: paragraphs("Comment", 2000),
  })
  .superRefine((value, ctx) => {
    if (value.answer === "changes" && !value.comment) {
      ctx.addIssue({ code: "custom", path: ["comment"], message: "Tell us what to change, for example the quantity, grade or port" });
    }
  });
export type QuoteAnswer = z.output<typeof quoteAnswerSchema>;
