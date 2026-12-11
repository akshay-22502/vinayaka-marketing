"use client";

import { useId, useRef, useState, type ChangeEvent } from "react";
import { DOCUMENTS_BUCKET } from "@/lib/admin/documents";
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES, checkUpload, newUuid, uploadPath } from "@/lib/admin/upload";
import {
  MAX_EMAIL_ATTACHMENTS,
  MAX_EMAIL_ATTACHMENT_BYTES,
  emailAttachmentFolder,
  type EmailAttachmentRef,
  type QuotationOption,
} from "@/lib/email/attachments";
import { formatBytes } from "@/lib/email/inbox";
import { getBrowserClient } from "@/lib/supabase/browser";

type Props = {
  value: EmailAttachmentRef[];
  onChange: (next: EmailAttachmentRef[]) => void;
  /** Quotations from Quote maker that can go as PDF. None hides that choice. */
  quotations?: QuotationOption[];
  disabled?: boolean;
  /** Tells the form a file is still uploading, so it waits before sending. */
  onUploadingChange?: (uploading: boolean) => void;
};

/**
 * Attachments for an email: files from the phone or computer (uploaded straight to private
 * storage, so big photos and PDFs work), and quotations from Quote maker, made into their PDF when
 * the email is sent. Each one shows with its size and a Remove button.
 */
export function EmailAttachmentPicker({ value, onChange, quotations = [], disabled = false, onUploadingChange }: Props) {
  const [uploading, setUploading] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [quotationChoice, setQuotationChoice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  // The latest list, for uploads that finish after other changes.
  const latest = useRef(value);
  latest.current = value;
  const id = useId();

  const uploadedBytes = value.reduce((sum, ref) => sum + (ref.kind === "upload" ? ref.size : 0), 0);
  const attachedQuotations = new Set(value.flatMap((ref) => (ref.kind === "quotation" ? [ref.id] : [])));
  const freeQuotations = quotations.filter((option) => !attachedQuotations.has(option.id));

  function update(next: EmailAttachmentRef[]) {
    latest.current = next;
    onChange(next);
  }

  async function onFilesChosen(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length) return;
    setProblem(null);

    if (latest.current.length + files.length > MAX_EMAIL_ATTACHMENTS) {
      setProblem(`Attach at most ${MAX_EMAIL_ATTACHMENTS} files to one email.`);
      return;
    }
    let total = uploadedBytes;
    for (const file of files) {
      const refusal = checkUpload(file, DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES);
      if (refusal) {
        setProblem(refusal);
        return;
      }
      total += file.size;
    }
    if (total > MAX_EMAIL_ATTACHMENT_BYTES) {
      setProblem(`Attachments can add up to ${MAX_EMAIL_ATTACHMENT_BYTES / 1024 / 1024} MB per email (many mail servers refuse more). Send the rest in a second email.`);
      return;
    }

    const names = files.map((file) => file.name);
    setUploading((now) => [...now, ...names]);
    onUploadingChange?.(true);
    const folder = emailAttachmentFolder();
    try {
      for (const file of files) {
        const path = uploadPath(folder, file.name, newUuid());
        const { error } = await getBrowserClient()
          .storage.from(DOCUMENTS_BUCKET)
          .upload(path, file, { contentType: file.type || undefined, upsert: false });
        if (error) {
          setProblem(`Could not upload "${file.name}": ${error.message}`);
          continue;
        }
        update([...latest.current, { kind: "upload", path, name: file.name, size: file.size }]);
      }
    } catch (thrown) {
      setProblem(`Could not upload: ${thrown instanceof Error ? thrown.message : "unknown error"}`);
    } finally {
      setUploading((now) => now.filter((name) => !names.includes(name)));
      onUploadingChange?.(false);
    }
  }

  function addQuotation(quotationId: string) {
    const option = quotations.find((entry) => entry.id === quotationId);
    setQuotationChoice("");
    if (!option || attachedQuotations.has(option.id)) return;
    if (latest.current.length >= MAX_EMAIL_ATTACHMENTS) {
      setProblem(`Attach at most ${MAX_EMAIL_ATTACHMENTS} files to one email.`);
      return;
    }
    setProblem(null);
    update([...latest.current, { kind: "quotation", id: option.id, name: option.label }]);
  }

  function remove(index: number) {
    update(latest.current.filter((_, position) => position !== index));
    setProblem(null);
    fileRef.current?.focus();
  }

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="font-semibold text-slate-900">Attachments</legend>

      {value.length ? (
        <ul className="space-y-2" aria-label="Attached">
          {value.map((ref, index) => (
            <li key={ref.kind === "upload" ? ref.path : ref.id} className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-2">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0 text-navy" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M7 3h7l5 5v13H7zM14 3v5h5" strokeLinejoin="round" />
              </svg>
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-medium text-slate-900 [overflow-wrap:anywhere]">{ref.name}</span>
                <span className="block text-slate-600">{ref.kind === "upload" ? formatBytes(ref.size) : "Quotation PDF, made when sent"}</span>
              </span>
              <button type="button" onClick={() => remove(index)} className="shrink-0 text-sm font-semibold text-red-700 underline underline-offset-4">
                Remove<span className="sr-only"> {ref.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {uploading.length ? (
        <p role="status" className="text-sm font-medium text-slate-700">
          Uploading {uploading.join(", ")}…
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800 [overflow-wrap:anywhere]">
          {problem}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={`${id}-files`} className="btn btn-secondary cursor-pointer">
          Attach files
        </label>
        <input
          ref={fileRef}
          id={`${id}-files`}
          type="file"
          multiple
          accept={DOCUMENT_ACCEPT}
          onChange={onFilesChosen}
          aria-describedby={`${id}-hint`}
          className="sr-only"
        />
      </div>

      {freeQuotations.length ? (
        <div>
          <label htmlFor={`${id}-quotation`} className="block text-sm font-semibold text-slate-800">
            Attach a quotation from Quote maker
          </label>
          <select
            id={`${id}-quotation`}
            value={quotationChoice}
            onChange={(event) => addQuotation(event.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base"
          >
            <option value="">Choose a quotation…</option>
            {freeQuotations.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <p id={`${id}-hint`} className="text-sm text-slate-600">
        PDF, photos (JPEG, PNG, WebP), Excel, Word or CSV. Up to {MAX_EMAIL_ATTACHMENTS} files and {MAX_EMAIL_ATTACHMENT_BYTES / 1024 / 1024} MB in all.
      </p>
    </fieldset>
  );
}
