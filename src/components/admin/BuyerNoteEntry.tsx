"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { ActionResult } from "@/lib/admin/action-result";
import { BUYER_NOTE_MAX, BUYER_STATUSES, BUYER_STATUS_LABELS, CONTACT_METHODS, CONTACT_METHOD_LABELS } from "@/lib/admin/buyers";
import { EntityForm } from "./EntityForm";
import { Field } from "./Field";
import { NoteDeleteButton } from "./NoteDeleteButton";

type NoteInput = { status: string; currentStatus: string; method: string; body: string };

type Props = {
  note: { id: string; body: string; status: string | null; method: string | null };
  /** The buyer's status now. */
  buyerStatus: string;
  /** The date line with the method and status tags, as the page draws it. */
  heading: ReactNode;
  /** The updateBuyerNote Server Action. */
  update: (noteId: string, input: NoteInput) => Promise<ActionResult>;
  /** The deleteBuyerNote Server Action. */
  remove: (id: string) => Promise<ActionResult>;
};

const STATUS_OPTIONS = [{ value: "", label: "No status change" }, ...BUYER_STATUSES.map((status) => ({ value: status, label: BUYER_STATUS_LABELS[status] }))];
const METHOD_OPTIONS = [{ value: "", label: "Just a note" }, ...CONTACT_METHODS.map((method) => ({ value: method, label: CONTACT_METHOD_LABELS[method] }))];

const small = "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold";

/**
 * One note in a buyer's Notes list, with Edit and Delete. Edit opens the note's text, contact method
 * and status in place; saving closes it again.
 */
export function BuyerNoteEntry({ note, buyerStatus, heading, update, remove }: Props) {
  const [editing, setEditing] = useState(false);

  const action = useCallback(
    async (_previous: ActionResult | null, form: FormData) => {
      const result = await update(note.id, {
        status: String(form.get("status") ?? ""),
        currentStatus: buyerStatus,
        method: String(form.get("method") ?? ""),
        body: String(form.get("body") ?? ""),
      });
      if (result.ok) setEditing(false);
      return result;
    },
    [note.id, buyerStatus, update],
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading}
        {editing ? null : (
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={() => setEditing(true)} className={`${small} text-navy hover:bg-slate-100`}>
              Edit<span className="sr-only"> note</span>
            </button>
            <NoteDeleteButton id={note.id} action={remove} />
          </div>
        )}
      </div>
      {editing ? (
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-4">
          <EntityForm action={action} listHref="/admin/buyers" submitLabel="Save note" onCancel={() => setEditing(false)}>
            <div className="space-y-6">
              <Field
                label="How did you contact them?"
                name="method"
                type="select"
                options={METHOD_OPTIONS}
                defaultValue={note.method ?? ""}
                hint={buyerStatus === "not_contacted" ? "Choosing a call, WhatsApp, email or meeting moves the buyer to Contacted." : undefined}
              />
              <Field
                label="Status"
                name="status"
                type="select"
                options={STATUS_OPTIONS}
                defaultValue={note.status ?? ""}
                hint="The buyer takes the status of the newest note that sets one."
              />
              <Field label="Note" name="body" type="textarea" rows={4} maxLength={BUYER_NOTE_MAX} spellCheck defaultValue={note.body} />
            </div>
          </EntityForm>
        </div>
      ) : note.body ? (
        <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-slate-900">{note.body}</p>
      ) : null}
    </>
  );
}
