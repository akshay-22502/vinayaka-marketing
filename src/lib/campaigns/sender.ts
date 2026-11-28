import "server-only";
import { Resend } from "resend";
import { CAMPAIGN_REPLY_TO, DEFAULT_CAMPAIGN_FROM } from "@/lib/admin/campaigns";
import { env } from "@/lib/env";

// Sends campaign emails through Resend's batch endpoint (up to 100 emails per request), so a whole
// campaign to our buyer list goes out in one or two requests and fits in one Server Action.

export type CampaignEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** The buyer's one-click unsubscribe address, for the List-Unsubscribe header. */
  oneClickUnsubscribeUrl: string;
};

/** What happened to each email, in the order given. */
export type SendOutcome = { ok: true; id: string } | { ok: false; error: string };

const BATCH_SIZE = 100;
const BATCH_TIMEOUT_MS = 25_000;

export const NOT_CONFIGURED_MESSAGE =
  "Email sending is not set up yet: RESEND_API_KEY is missing on Vercel. Add it (and verify terratechbharat.com in Resend), then send again.";

/** Whether campaign emails can really be sent here (a Resend key, or the local log-only fallback). */
export function campaignSendingReady(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim()) || env.devFallbacksAllowed();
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
 * Without a Resend key it refuses everything, except in local runs with ALLOW_DEV_FALLBACKS,
 * where it logs each email and counts it as sent.
 */
export async function sendCampaignEmails(emails: readonly CampaignEmail[]): Promise<SendOutcome[]> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    if (!env.devFallbacksAllowed()) return emails.map(() => ({ ok: false, error: NOT_CONFIGURED_MESSAGE }));
    return emails.map((email, index) => {
      console.info("[mail:dev] Campaign email not sent (no RESEND_API_KEY).", JSON.stringify({ to: email.to, subject: email.subject }));
      return { ok: true, id: `dev-${index}` };
    });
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
