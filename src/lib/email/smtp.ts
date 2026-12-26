import "server-only";
import nodemailer from "nodemailer";
import type { EmailAttachment } from "@/lib/email/attachments-server";

// Sending through a mailbox over SMTP (Hostinger's info@terratechbharat.com by default), as an
// alternative to Resend that needs no DNS work: the mailbox's own domain records already cover it.
// Only SMTP_PASSWORD is required; the rest default to the Hostinger mailbox.

export const SMTP_DEFAULTS = {
  host: "smtp.hostinger.com",
  port: 465,
  user: "info@terratechbharat.com",
} as const;

export type SmtpConfig = { host: string; port: number; user: string; password: string };

/** The SMTP settings from the environment, or null when SMTP_PASSWORD is not set. */
export function smtpConfig(): SmtpConfig | null {
  const password = process.env.SMTP_PASSWORD?.trim();
  if (!password) return null;
  const port = Number(process.env.SMTP_PORT?.trim() || SMTP_DEFAULTS.port);
  return {
    host: process.env.SMTP_HOST?.trim() || SMTP_DEFAULTS.host,
    port: Number.isInteger(port) && port > 0 ? port : SMTP_DEFAULTS.port,
    user: process.env.SMTP_USER?.trim() || SMTP_DEFAULTS.user,
    password,
  };
}

/**
 * The From line for mail sent over SMTP. Mail servers refuse (or mark as spam) a From address other
 * than the signed-in mailbox, so the address is always the mailbox; the display name is kept.
 */
export function smtpFrom(preferred: string, user: string): string {
  const match = /^\s*(.*?)\s*<[^>]+>\s*$/.exec(preferred);
  const name = match?.[1]?.replace(/^"|"$/g, "").trim();
  return name ? `${name} <${user}>` : user;
}

export type SmtpMessage = {
  from: string;
  to: string;
  /** Others who get a copy, shown on the email. */
  cc?: readonly string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: readonly EmailAttachment[];
};

/** One SMTP connection reused for a run of emails; close it when done. */
export function openSmtp(config: SmtpConfig) {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: { user: config.user, pass: config.password },
    pool: true,
    maxConnections: 1,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    /** Sends one email and returns its message id. Rejects when the server refuses it. */
    async send(message: SmtpMessage): Promise<string> {
      const info = await transport.sendMail({
        from: smtpFrom(message.from, config.user),
        to: message.to,
        cc: message.cc?.length ? [...message.cc] : undefined,
        subject: message.subject,
        html: message.html,
        text: message.text,
        replyTo: message.replyTo,
        headers: message.headers,
        attachments: message.attachments?.map((file) => ({ filename: file.filename, content: file.content, contentType: file.contentType })),
      });
      return info.messageId ?? "";
    },
    close() {
      transport.close();
    },
  };
}
