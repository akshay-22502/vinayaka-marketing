import { z } from "zod";
import { paragraphs } from "./schemas";

// The four logs on a buyer, each with its own status:
//   Company log  - notes and the company status (wholesale_buyer_notes, wholesale_buyers.status)
//   Email log    - emails, logged by hand (wholesale_buyer_logs kind "email")
//   Call log     - phone calls and WhatsApp, logged by hand (wholesale_buyer_logs kind "call")
//   Campaign log - campaign emails, filled in automatically (email_campaign_recipients)
// The buyer row keeps the latest status of the email, call and campaign logs (email_status,
// call_status, campaign_status), kept by database triggers. Plain module: pages, actions and tests share it.

export const LOG_KINDS = ["email", "call"] as const;
export type LogKind = (typeof LOG_KINDS)[number];

export const EMAIL_LOG_STATUSES = ["sent", "replied", "no_reply", "bounced"] as const;
export type EmailLogStatus = (typeof EMAIL_LOG_STATUSES)[number];
export const EMAIL_LOG_LABELS: Record<EmailLogStatus, string> = { sent: "Sent", replied: "Replied", no_reply: "No reply", bounced: "Bounced" };

export const CALL_LOG_STATUSES = ["answered", "no_answer", "call_back", "wrong_number"] as const;
export type CallLogStatus = (typeof CALL_LOG_STATUSES)[number];
export const CALL_LOG_LABELS: Record<CallLogStatus, string> = {
  answered: "Answered",
  no_answer: "No answer",
  call_back: "Call back",
  wrong_number: "Wrong number",
};

export const CALL_CHANNELS = ["phone", "whatsapp"] as const;
export type CallChannel = (typeof CALL_CHANNELS)[number];
export const CALL_CHANNEL_LABELS: Record<CallChannel, string> = { phone: "Phone", whatsapp: "WhatsApp" };

export const CAMPAIGN_LOG_STATUSES = ["sent", "opened", "clicked", "replied", "unsubscribed"] as const;
export type CampaignLogStatus = (typeof CAMPAIGN_LOG_STATUSES)[number];
export const CAMPAIGN_LOG_LABELS: Record<CampaignLogStatus, string> = {
  sent: "Sent",
  opened: "Opened",
  clicked: "Clicked",
  replied: "Replied",
  unsubscribed: "Unsubscribed",
};

/** The colour family of a status chip. The words carry the meaning; colour only helps. */
export type Tone = "slate" | "sky" | "amber" | "green" | "red" | "violet";

export const EMAIL_LOG_TONES: Record<EmailLogStatus, Tone> = { sent: "sky", replied: "green", no_reply: "amber", bounced: "red" };
export const CALL_LOG_TONES: Record<CallLogStatus, Tone> = { answered: "green", no_answer: "amber", call_back: "violet", wrong_number: "red" };
export const CAMPAIGN_LOG_TONES: Record<CampaignLogStatus, Tone> = { sent: "slate", opened: "sky", clicked: "amber", replied: "green", unsubscribed: "red" };

export function isEmailLogStatus(value: unknown): value is EmailLogStatus {
  return typeof value === "string" && (EMAIL_LOG_STATUSES as readonly string[]).includes(value);
}
export function isCallLogStatus(value: unknown): value is CallLogStatus {
  return typeof value === "string" && (CALL_LOG_STATUSES as readonly string[]).includes(value);
}
export function isCampaignLogStatus(value: unknown): value is CampaignLogStatus {
  return typeof value === "string" && (CAMPAIGN_LOG_STATUSES as readonly string[]).includes(value);
}

/** The label of a status in a log, or null when it is not one of that log's statuses. */
export function logStatusLabel(kind: LogKind | "campaign", status: string | null | undefined): string | null {
  if (kind === "email") return isEmailLogStatus(status) ? EMAIL_LOG_LABELS[status] : null;
  if (kind === "call") return isCallLogStatus(status) ? CALL_LOG_LABELS[status] : null;
  return isCampaignLogStatus(status) ? CAMPAIGN_LOG_LABELS[status] : null;
}

export function logStatusTone(kind: LogKind | "campaign", status: string | null | undefined): Tone {
  if (kind === "email") return isEmailLogStatus(status) ? EMAIL_LOG_TONES[status] : "slate";
  if (kind === "call") return isCallLogStatus(status) ? CALL_LOG_TONES[status] : "slate";
  return isCampaignLogStatus(status) ? CAMPAIGN_LOG_TONES[status] : "slate";
}

/** The tabs of a buyer's page (?tab=). "call" in ?log= (the old "Log a call" link) opens Calls. */
export const BUYER_TABS = ["company", "emails", "calls", "campaigns"] as const;
export type BuyerTab = (typeof BUYER_TABS)[number];
export const BUYER_TAB_LABELS: Record<BuyerTab, string> = { company: "Company", emails: "Emails", calls: "Calls", campaigns: "Campaigns" };

export function parseBuyerTab(tab: unknown, log?: unknown): BuyerTab {
  if (typeof tab === "string" && (BUYER_TABS as readonly string[]).includes(tab)) return tab as BuyerTab;
  if (log === "call" || log === "whatsapp") return "calls";
  if (log === "email") return "emails";
  return "company";
}

// List filters (?email_log=, ?call_log=, ?campaign_log=) -------------------------------------------

/** A log filter: "" for any buyer, "none" for nothing logged yet, "any" for something logged, or one status. */
export type LogFilter = string;

export function parseLogFilter(kind: LogKind | "campaign", value: unknown): LogFilter {
  const text = Array.isArray(value) ? value[0] : value;
  if (text === "none" || text === "any") return text;
  return logStatusLabel(kind, typeof text === "string" ? text : null) ? (text as string) : "";
}

/** What a log filter button says. */
export function logFilterSummary(kind: LogKind | "campaign", filter: LogFilter): string {
  if (filter === "") return "All";
  if (filter === "none") return kind === "call" ? "Not called yet" : kind === "email" ? "Nothing logged" : "No campaign yet";
  if (filter === "any") return kind === "call" ? "Called" : kind === "email" ? "Any email" : "Got a campaign";
  return logStatusLabel(kind, filter) ?? "All";
}

// Forms --------------------------------------------------------------------------------------------

export const LOG_BODY_MAX = 5000;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in India (YYYY-MM-DD), the default "When" of a new entry. */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * When an entry happened: now when the date is today in India, otherwise noon IST that day, so
 * an entry logged late keeps its real day and its place in the log.
 */
export function happenedAt(date: string, now: Date = new Date()): string {
  if (date === todayIst(now)) return now.toISOString();
  return new Date(`${date}T12:00:00+05:30`).toISOString();
}

const dateField = (label: string) =>
  z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))), `Enter ${label} as a date`);

/**
 * A new or changed email or call entry. Called as addBuyerLog(buyerId, { kind, status, channel,
 * body, date, followUpOn }). Calls need a channel (phone or WhatsApp); emails have none.
 */
export const buyerLogSchema = z
  .object({
    kind: z.enum(LOG_KINDS, { error: "Choose email or call" }),
    status: z.string().trim().default(""),
    channel: z.string().trim().default(""),
    body: paragraphs("Note", LOG_BODY_MAX),
    date: dateField("the date"),
    followUpOn: dateField("the follow-up"),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "email" && !isEmailLogStatus(value.status)) ctx.addIssue({ code: "custom", path: ["status"], message: "Choose what happened" });
    if (value.kind === "call" && !isCallLogStatus(value.status)) ctx.addIssue({ code: "custom", path: ["status"], message: "Choose what happened" });
    if (value.kind === "call" && !(CALL_CHANNELS as readonly string[]).includes(value.channel)) ctx.addIssue({ code: "custom", path: ["channel"], message: "Choose phone or WhatsApp" });
    if (value.date !== "" && value.date > todayIst()) ctx.addIssue({ code: "custom", path: ["date"], message: "The date can't be in the future" });
  })
  .transform((value) => ({
    kind: value.kind,
    status: value.status,
    channel: value.kind === "call" ? (value.channel as CallChannel) : null,
    body: value.body,
    follow_up_on: value.followUpOn === "" ? null : value.followUpOn,
    happened_at: happenedAt(value.date === "" ? todayIst() : value.date),
  }));

export type BuyerLogInput = z.output<typeof buyerLogSchema>;

/** One email or call entry, as the buyer page reads it. */
export type BuyerLogRow = {
  id: string;
  kind: LogKind;
  status: string;
  channel: string | null;
  body: string;
  follow_up_on: string | null;
  happened_at: string;
};

export const BUYER_LOG_COLUMNS = "id, kind, status, channel, body, follow_up_on, happened_at";

/** The date part (YYYY-MM-DD, India time) of a timestamp, for the "When" field of an edit. */
export function istDate(iso: string): string {
  return todayIst(new Date(iso));
}

/** How far one campaign email got: replied, clicked, opened, or only sent. */
export function campaignEmailStatus(row: { replied_at?: string | null; clicked_at?: string | null; opened_at?: string | null }): CampaignLogStatus {
  if (row.replied_at) return "replied";
  if (row.clicked_at) return "clicked";
  if (row.opened_at) return "opened";
  return "sent";
}
