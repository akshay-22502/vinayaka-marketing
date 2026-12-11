"use client";

import { useState } from "react";
import type { ActionResult } from "@/lib/admin/action-result";
import { CALL_CHANNEL_LABELS, type BuyerLogRow } from "@/lib/admin/buyer-logs";
import { formatDateIst } from "@/lib/format";
import { BuyerLogForm, type LogInput } from "./BuyerLogForm";
import { LogStatusBadge } from "./LogStatusBadge";
import { NoteDeleteButton } from "./NoteDeleteButton";

const small = "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold";

/** One entry of the Email or Call log, with Edit and Delete. */
export function BuyerLogEntry({
  entry,
  buyerId,
  update,
  remove,
}: {
  entry: BuyerLogRow;
  buyerId: string;
  update: (id: string, input: LogInput) => Promise<ActionResult>;
  remove: (id: string) => Promise<ActionResult>;
}) {
  const [editing, setEditing] = useState(false);
  const channel = entry.channel === "phone" || entry.channel === "whatsapp" ? CALL_CHANNEL_LABELS[entry.channel] : null;

  return (
    <div className="relative pl-6">
      <span aria-hidden className="absolute left-0 top-2 size-2.5 rounded-full bg-slate-400 ring-4 ring-white" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <LogStatusBadge kind={entry.kind} status={entry.status} />
          {channel ? <span className="font-semibold text-slate-700">{channel}</span> : null}
          <span className="text-slate-600">{formatDateIst(entry.happened_at)}</span>
          {entry.follow_up_on ? (
            <span className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-900">
              {entry.kind === "call" ? "Call back" : "Follow up"} {formatDateIst(`${entry.follow_up_on}T12:00:00+05:30`)}
            </span>
          ) : null}
        </p>
        {editing ? null : (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setEditing(true)} className={`${small} text-navy hover:bg-slate-100`}>
              Edit<span className="sr-only"> entry</span>
            </button>
            <NoteDeleteButton id={entry.id} action={remove} noun="entry" />
          </div>
        )}
      </div>
      {editing ? (
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-4">
          <BuyerLogForm kind={entry.kind} buyerId={buyerId} entry={entry} save={update} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />
        </div>
      ) : entry.body ? (
        <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-slate-900">{entry.body}</p>
      ) : null}
    </div>
  );
}
