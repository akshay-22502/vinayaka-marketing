import "server-only";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import type { EmailAttachment } from "@/lib/email/attachments-server";
import { saveToSent } from "@/lib/email/imap";
import { smtpConfig, smtpFrom } from "@/lib/email/smtp";
import { env } from "@/lib/env";

/** The name shown on emails sent from the admin inbox. */
export const INBOX_FROM_NAME = "TerraTechBharat";

export type OutgoingReply = {
  to: string;
  cc?: string[];
  subject: string;
  text: string;
  html: string;
  inReplyTo?: string;
  references?: string;
  attachments?: readonly EmailAttachment[];
  /** The name shown as the sender; INBOX_FROM_NAME when not given. */
  fromName?: string;
};

/** The display name of a From line such as "Akshay at TerraTechBharat <info@...>". */
export function fromName(from: string): string {
  const match = /^\s*(.*?)\s*<[^>]+>\s*$/.exec(from);
  return match?.[1]?.replace(/^"|"$/g, "").trim() || INBOX_FROM_NAME;
}

/**
 * Sends one email from the mailbox over SMTP, then saves a copy in the mailbox's Sent folder so
 * it shows in webmail and in Admin > Inbox > Sent (sending over SMTP does not do that by itself).
 * Rejects when the server refuses the email. A failure to save the copy is only logged: the
 * email has gone by then.
 */
/** Whether sendFromMailbox can send here (the mailbox password, or the local log-only fallback). */
export function mailboxSendingReady(): boolean {
  return smtpConfig() !== null || env.devFallbacksAllowed();
}

export async function sendFromMailbox(reply: OutgoingReply): Promise<void> {
  const config = smtpConfig();
  if (!config) {
    if (!env.devFallbacksAllowed()) throw new Error("Email sending is not set up (SMTP_PASSWORD).");
    // Local runs and e2e: log the email instead of sending it.
    console.info("[mail:dev] Email not sent (no SMTP_PASSWORD).", JSON.stringify({ to: reply.to, cc: reply.cc ?? [], subject: reply.subject, attachments: reply.attachments?.map((file) => file.filename) ?? [] }));
    return;
  }

  const raw = await new MailComposer({
    from: smtpFrom(`${reply.fromName || INBOX_FROM_NAME} <${config.user}>`, config.user),
    to: reply.to,
    cc: reply.cc?.length ? reply.cc : undefined,
    subject: reply.subject,
    text: reply.text,
    html: reply.html,
    inReplyTo: reply.inReplyTo,
    references: reply.references,
    attachments: reply.attachments?.map((file) => ({ filename: file.filename, content: file.content, contentType: file.contentType })),
  })
    .compile()
    .build();

  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({ envelope: { from: config.user, to: [reply.to, ...(reply.cc ?? [])] }, raw });
  } finally {
    transport.close();
  }

  try {
    await saveToSent(raw);
  } catch (error) {
    console.error("The reply was sent but could not be saved in the Sent folder", error);
  }
}
