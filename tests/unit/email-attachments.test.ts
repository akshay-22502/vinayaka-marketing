import { describe, expect, it } from "vitest";
import {
  MAX_EMAIL_ATTACHMENTS,
  MAX_EMAIL_ATTACHMENT_BYTES,
  attachmentsNote,
  cleanFileName,
  emailAttachmentFolder,
  isEmailUploadPath,
  parseAttachments,
} from "@/lib/email/attachments";
import { messageHtml } from "@/lib/email/inbox";
import { uploadPath } from "@/lib/admin/upload";

const UUID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const path = uploadPath(emailAttachmentFolder(new Date("2026-12-08T10:00:00Z")), "Site photo 1.JPG", UUID);

describe("email attachment paths", () => {
  it("puts uploads in a month folder under email-attachments", () => {
    expect(path).toBe(`email-attachments/2026-12/${UUID}-site-photo-1.jpg`);
    expect(isEmailUploadPath(path)).toBe(true);
  });

  it("refuses any other document in the bucket", () => {
    expect(isEmailUploadPath(`purchases/${UUID}/${UUID}-invoice.pdf`)).toBe(false);
    expect(isEmailUploadPath(`email-attachments/2026-12/../purchases/${UUID}-x.pdf`)).toBe(false);
    expect(isEmailUploadPath("email-attachments/2026-12/whatever.pdf")).toBe(false);
  });
});

describe("parseAttachments", () => {
  it("treats nothing as no attachments", () => {
    expect(parseAttachments(undefined)).toEqual({ ok: true, refs: [] });
    expect(parseAttachments([])).toEqual({ ok: true, refs: [] });
  });

  it("keeps uploads and quotations, dropping repeats", () => {
    const parsed = parseAttachments([
      { kind: "upload", path, name: "Site photo 1.JPG", size: 1000 },
      { kind: "upload", path, name: "Site photo 1.JPG", size: 1000 },
      { kind: "quotation", id: UUID, name: "TTB-QT-261208-01 · Acme" },
    ]);
    expect(parsed).toEqual({
      ok: true,
      refs: [
        { kind: "upload", path, name: "Site photo 1.JPG", size: 1000 },
        { kind: "quotation", id: UUID, name: "TTB-QT-261208-01 · Acme" },
      ],
    });
  });

  it("refuses foreign paths, bad ids, too many and too big", () => {
    expect(parseAttachments([{ kind: "upload", path: "purchases/x.pdf", name: "x", size: 1 }]).ok).toBe(false);
    expect(parseAttachments([{ kind: "quotation", id: "nope" }]).ok).toBe(false);
    expect(parseAttachments("x").ok).toBe(false);
    const many = Array.from({ length: MAX_EMAIL_ATTACHMENTS + 1 }, () => ({ kind: "quotation", id: UUID }));
    expect(parseAttachments(many).ok).toBe(false);
    const big = parseAttachments([{ kind: "upload", path, name: "big.pdf", size: MAX_EMAIL_ATTACHMENT_BYTES + 1 }]);
    expect(big.ok).toBe(false);
  });
});

describe("cleanFileName and notes", () => {
  it("strips folders and characters mail programs dislike", () => {
    expect(cleanFileName('C:\\fakepath\\quote "final".pdf')).toBe("quote final.pdf");
    expect(cleanFileName("")).toBe("attachment");
  });

  it("lists attachments in the buyer note", () => {
    expect(attachmentsNote([])).toBe("");
    expect(attachmentsNote(["a.pdf", "b.jpg"])).toBe(" Attached: a.pdf, b.jpg.");
  });

  it("writes a plain message as HTML with line breaks and nothing unescaped", () => {
    expect(messageHtml("Dear <Sir>,\nHello")).toContain("Dear &lt;Sir&gt;,<br>Hello");
  });
});
