import "server-only";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { saveToSent } from "@/lib/email/imap";
import { smtpConfig, smtpFrom } from "@/lib/email/smtp";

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
};

/**
 * Sends one email from the mailbox over SMTP, then saves a copy in the mailbox's Sent folder so
 * it shows in webmail and in Admin > Inbox > Sent (sending over SMTP does not do that by itself).
 * Rejects when the server refuses the email. A failure to save the copy is only logged: the
 * email has gone by then.
 */
export async function sendFromMailbox(reply: OutgoingReply): Promise<void> {
  const config = smtpConfig();
  if (!config) throw new Error("Email sending is not set up (SMTP_PASSWORD).");

  const raw = await new MailComposer({
    from: smtpFrom(`${INBOX_FROM_NAME} <${config.user}>`, config.user),
    to: reply.to,
    cc: reply.cc?.length ? reply.cc : undefined,
    subject: reply.subject,
    text: reply.text,
    html: reply.html,
    inReplyTo: reply.inReplyTo,
    references: reply.references,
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
