"use client";

import { useId, useState } from "react";
import { MERGE_TAGS, SAMPLE_MERGE_VALUES, fillMergeTags, unknownMergeTags } from "@/lib/admin/campaigns";
import { EmailPreview } from "./EmailPreview";
import { useFormErrors } from "./EntityForm";
import { Field, controlClass } from "./Field";

type Props = { template: { name: string; subject: string; html: string; updated_at: string } | null };

/** Name, subject and HTML of an email template, with a live preview filled with example values. */
export function TemplateFields({ template }: Props) {
  const [html, setHtml] = useState(template?.html ?? "");
  const [subject, setSubject] = useState(template?.subject ?? "");
  const errors = useFormErrors();
  const id = useId();
  const error = errors.html;
  const unknown = unknownMergeTags(`${subject}\n${html}`);

  return (
    <div key={template?.updated_at ?? "new"} className="space-y-6">
      <Field label="Template name" name="name" required maxLength={120} defaultValue={template?.name} hint="Only you see this, for example Personal letter." />
      <div>
        <label htmlFor={`${id}-subject`} className="text-sm font-semibold text-slate-800">
          Subject line <span aria-hidden="true" className="text-red-700">*</span>
        </label>
        <input
          id={`${id}-subject`}
          name="subject"
          maxLength={200}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          aria-invalid={errors.subject ? true : undefined}
          className={controlClass}
          autoComplete="off"
        />
        {errors.subject ? (
          <p role="alert" className="mt-1.5 text-sm font-medium text-red-700">
            {errors.subject}
          </p>
        ) : null}
        <p className="mt-1.5 text-sm text-slate-600">Example: {fillMergeTags(subject, SAMPLE_MERGE_VALUES, { html: false }) || "–"}</p>
      </div>

      <div>
        <label htmlFor={`${id}-html`} className="text-sm font-semibold text-slate-800">
          Email HTML <span aria-hidden="true" className="text-red-700">*</span>
        </label>
        <p id={`${id}-tags`} className="mt-0.5 text-sm text-slate-600">
          Merge tags filled in for each buyer:
        </p>
        <ul className="mt-1 space-y-0.5 text-sm text-slate-700">
          {MERGE_TAGS.map((entry) => (
            <li key={entry.tag}>
              <code className="rounded bg-slate-100 px-1 font-mono text-[13px] text-navy">{entry.tag}</code> {entry.meaning}
            </li>
          ))}
        </ul>
        <textarea
          id={`${id}-html`}
          name="html"
          rows={12}
          value={html}
          onChange={(event) => setHtml(event.target.value)}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-tags`}
          className={`${controlClass} font-mono text-xs leading-relaxed`}
        />
        {error ? (
          <p role="alert" className="mt-1.5 text-sm font-medium text-red-700">
            {error}
          </p>
        ) : null}
        {unknown.length > 0 ? (
          <p className="mt-1.5 text-sm font-medium text-amber-800">
            Not a merge tag we know, so it will be sent as written: {unknown.join(", ")}
          </p>
        ) : null}
      </div>

      <section aria-label="Preview">
        <h2 className="text-sm font-semibold text-slate-800">Preview (with example buyer details)</h2>
        <div className="mt-2">
          <EmailPreview html={fillMergeTags(html, SAMPLE_MERGE_VALUES, { html: true })} title="Email template preview" />
        </div>
      </section>
    </div>
  );
}
