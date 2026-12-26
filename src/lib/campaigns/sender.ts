import "server-only";
import { Resend } from "resend";
import { CAMPAIGN_REPLY_TO, DEFAULT_CAMPAIGN_FROM } from "@/lib/admin/campaigns";
import type { EmailAttachment } from "@/lib/email/attachments-server";
import { openSmtp, smtpConfig } from "@/lib/email/smtp";
import { env } from "@/lib/env";

// Sends campaign emails through the info@ mailbox over SMTP when SMTP_PASSWORD is set (one connection,
// one email after another), otherwise through Resend's batch endpoint (up to 100 emails per request).

export type CampaignEmail = {
  to: string;
  /** Others at the company who get a copy (only from a buyer's page; campaigns send none). */
  cc?: readonly string[];
  subject: string;
  html: string;
  text: string;
  /** The buyer's one-click unsubscribe address, for the List-Unsubscribe header. */
  oneClickUnsubscribeUrl: string;
  /** Files sent with this email (only from a buyer's page; campaigns send none). */
  attachments?: readonly EmailAttachment[];
};

/** What happened to each email, in the order given. */
export type SendOutcome = { ok: true; id: string } | { ok: false; error: string };

const BATCH_SIZE = 100;
const BATCH_TIMEOUT_MS = 25_000;

export const NOT_CONFIGURED_MESSAGE =
  "Email sending is not set up yet: add SMTP_PASSWORD (the info@terratechbharat.com mailbox password) on Vercel, redeploy, then send again.";

/** Whether campaign emails can really be sent here (a mailbox password, a Resend key, or the local log-only fallback). */
export function campaignSendingReady(): boolean {
  return smtpConfig() !== null || Boolean(process.env.RESEND_API_KEY?.trim()) || env.devFallbacksAllowed();
}

/** Stops a hung SMTP run before the Server Action's 60 seconds run out; the rest are reported as not sent. */
const SMTP_RUN_BUDGET_MS = 45_000;

async function sendOverSmtp(emails: readonly CampaignEmail[]): Promise<SendOutcome[]> {
  const config = smtpConfig();
  if (!config) return [];
  const smtp = openSmtp(config);
  const from = campaignFrom();
  const started = Date.now();
  const outcomes: SendOutcome[] = [];
  try {
    for (const email of emails) {
      if (Date.now() - started > SMTP_RUN_BUDGET_MS) {
        outcomes.push({ ok: false, error: "Not sent: time ran out. Send again to reach the rest." });
        continue;
      }
      try {
        const id = await smtp.send({
          from,
          to: email.to,
          cc: email.cc,
          replyTo: CAMPAIGN_REPLY_TO,
          subject: email.subject,
          html: email.html,
          text: email.text,
          attachments: email.attachments,
          headers: {
            "List-Unsubscribe": `<${email.oneClickUnsubscribeUrl}>, <mailto:${CAMPAIGN_REPLY_TO}?subject=Unsubscribe>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        });
        outcomes.push({ ok: true, id });
      } catch (error) {
        outcomes.push({ ok: false, error: error instanceof Error ? error.message : "Sending failed" });
      }
    }
  } finally {
    smtp.close();
  }
  return outcomes;
}

/** The From line of campaign emails: CAMPAIGN_FROM, or Akshay at info@terratechbharat.com. */
export function campaignFrom(): string {
  return process.env.CAMPAIGN_FROM?.trim() || DEFAULT_CAMPAIGN_FROM;
}

async function withTimeout<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Resend did not answer within ${ms / 1000} seconds`)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends the emails and reports each one. Never throws for a refused email: the outcome says why.
 * Uses the mailbox over SMTP when SMTP_PASSWORD is set, else Resend. Without either it refuses everything, except in local runs with ALLOW_DEV_FALLBACKS,
 * where it logs each email and counts it as sent.
 */
export async function sendCampaignEmails(emails: readonly CampaignEmail[]): Promise<SendOutcome[]> {
  if (smtpConfig()) return sendOverSmtp(emails);
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    if (!env.devFallbacksAllowed()) return emails.map(() => ({ ok: false, error: NOT_CONFIGURED_MESSAGE }));
    return emails.map((email, index) => {
      console.info("[mail:dev] Campaign email not sent (no RESEND_API_KEY).", JSON.stringify({ to: email.to, cc: email.cc ?? [], subject: email.subject }));
      return { ok: true, id: `dev-${index}` };
    });
  }

  // Resend's batch endpoint takes no attachments, and only the mailbox (SMTP) is used live.
  if (emails.some((email) => email.attachments?.length)) {
    return emails.map(() => ({ ok: false, error: "Attachments can only be sent through the info@ mailbox: add SMTP_PASSWORD on Vercel." }));
  }

  const resend = new Resend(apiKey);
  const from = campaignFrom();
  const outcomes: SendOutcome[] = [];

  for (let start = 0; start < emails.length; start += BATCH_SIZE) {
    const chunk = emails.slice(start, start + BATCH_SIZE);
    try {
      const response = await withTimeout(
        resend.batch.send(
          chunk.map((email) => ({
            from,
            to: email.to,
            cc: email.cc?.length ? [...email.cc] : undefined,
            replyTo: CAMPAIGN_REPLY_TO,
            subject: email.subject,
            html: email.html,
            text: email.text,
            headers: {
              "List-Unsubscribe": `<${email.oneClickUnsubscribeUrl}>, <mailto:${CAMPAIGN_REPLY_TO}?subject=Unsubscribe>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          })),
          { batchValidation: "permissive" },
        ),
        BATCH_TIMEOUT_MS,
      );
      if (response.error || !response.data) {
        const message = response.error?.message ?? "Resend gave no answer";
        for (let index = 0; index < chunk.length; index += 1) outcomes.push({ ok: false, error: message });
        continue;
      }
      // In permissive mode the refused emails are listed by index; the ids are for the others, in order.
      const refused = new Map((response.data.errors ?? []).map((entry) => [entry.index, entry.message]));
      const ids = response.data.data.map((entry) => entry.id);
      let next = 0;
      for (let index = 0; index < chunk.length; index += 1) {
        const error = refused.get(index);
        if (error !== undefined) outcomes.push({ ok: false, error });
        else outcomes.push({ ok: true, id: ids[next++] ?? "" });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sending failed";
      for (let index = 0; index < chunk.length; index += 1) outcomes.push({ ok: false, error: message });
    }
  }
  return outcomes;
}
