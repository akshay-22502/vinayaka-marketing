import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, close, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn();
  const close = vi.fn();
  return { sendMail, close, createTransport: vi.fn(() => ({ sendMail, close })) };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("resend", () => ({ Resend: class {} }));

import { smtpConfig, smtpFrom } from "@/lib/email/smtp";
import { createMailer } from "@/lib/quote/mailer";
import { campaignSendingReady, sendCampaignEmails } from "@/lib/campaigns/sender";

beforeEach(() => {
  sendMail.mockReset();
  close.mockReset();
  createTransport.mockClear();
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("ALLOW_DEV_FALLBACKS", "");
  vi.stubEnv("SMTP_HOST", "");
  vi.stubEnv("SMTP_PORT", "");
  vi.stubEnv("SMTP_USER", "");
  vi.stubEnv("MAIL_FROM", "");
  vi.stubEnv("CAMPAIGN_FROM", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("smtpConfig", () => {
  it("is off without a password", () => {
    vi.stubEnv("SMTP_PASSWORD", "");
    expect(smtpConfig()).toBeNull();
  });
  it("defaults to the Hostinger info@ mailbox", () => {
    vi.stubEnv("SMTP_PASSWORD", "pw");
    expect(smtpConfig()).toEqual({ host: "smtp.hostinger.com", port: 465, user: "info@terratechbharat.com", password: "pw" });
  });
  it("takes host, port and user from the environment", () => {
    vi.stubEnv("SMTP_PASSWORD", "pw");
    vi.stubEnv("SMTP_HOST", "mail.example.test");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "me@example.test");
    expect(smtpConfig()).toEqual({ host: "mail.example.test", port: 587, user: "me@example.test", password: "pw" });
  });
});

describe("smtpFrom", () => {
  it("keeps the display name but uses the mailbox address", () => {
    expect(smtpFrom("TerraTechBharat <quotes@terratechbharat.com>", "info@terratechbharat.com")).toBe("TerraTechBharat <info@terratechbharat.com>");
    expect(smtpFrom('"Akshay at TerraTechBharat" <x@y.z>', "info@t.com")).toBe("Akshay at TerraTechBharat <info@t.com>");
  });
  it("uses the bare mailbox when there is no display name", () => {
    expect(smtpFrom("quotes@terratechbharat.com", "info@terratechbharat.com")).toBe("info@terratechbharat.com");
  });
});

describe("quote mailer over SMTP", () => {
  it("sends through the mailbox, from its address, with reply-to", async () => {
    vi.stubEnv("SMTP_PASSWORD", "pw");
    sendMail.mockResolvedValue({ messageId: "m1" });
    await createMailer().send({ to: "team@example.test", subject: "S", html: "<p>h</p>", text: "h", replyTo: "buyer@example.test" });
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: "smtp.hostinger.com", port: 465, secure: true, auth: { user: "info@terratechbharat.com", pass: "pw" } }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: "TerraTechBharat <info@terratechbharat.com>", to: "team@example.test", replyTo: "buyer@example.test" }));
    expect(close).toHaveBeenCalled();
  });
  it("rejects when the server refuses", async () => {
    vi.stubEnv("SMTP_PASSWORD", "pw");
    sendMail.mockRejectedValue(new Error("535 auth failed"));
    await expect(createMailer().send({ to: "t@e.test", subject: "S", html: "", text: "" })).rejects.toThrow(/535 auth failed/);
  });
});

describe("campaign sender over SMTP", () => {
  const email = (to: string) => ({ to, subject: "Hi", html: "<p>x</p>", text: "x", oneClickUnsubscribeUrl: "https://www.terratechbharat.com/api/unsubscribe?t=1" });

  it("is ready with only a mailbox password", () => {
    vi.stubEnv("SMTP_PASSWORD", "pw");
    expect(campaignSendingReady()).toBe(true);
    vi.stubEnv("SMTP_PASSWORD", "");
    expect(campaignSendingReady()).toBe(false);
  });

  it("sends each email on one connection and reports each outcome", async () => {
    vi.stubEnv("SMTP_PASSWORD", "pw");
    sendMail.mockResolvedValueOnce({ messageId: "a" }).mockRejectedValueOnce(new Error("550 no such user")).mockResolvedValueOnce({ messageId: "c" });
    const outcomes = await sendCampaignEmails([email("a@e.test"), email("b@e.test"), email("c@e.test")]);
    expect(outcomes).toEqual([{ ok: true, id: "a" }, { ok: false, error: "550 no such user" }, { ok: true, id: "c" }]);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenNthCalledWith(1, expect.objectContaining({
      from: "Akshay at TerraTechBharat <info@terratechbharat.com>",
      replyTo: "info@terratechbharat.com",
      headers: expect.objectContaining({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }),
    }));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
