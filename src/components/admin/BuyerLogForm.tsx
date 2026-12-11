"use client";

import { useCallback, useId } from "react";
import type { ActionResult } from "@/lib/admin/action-result";
import {
  CALL_CHANNELS,
  CALL_CHANNEL_LABELS,
  CALL_LOG_LABELS,
  CALL_LOG_STATUSES,
  CALL_LOG_TONES,
  EMAIL_LOG_LABELS,
  EMAIL_LOG_STATUSES,
  EMAIL_LOG_TONES,
  LOG_BODY_MAX,
  istDate,
  todayIst,
  type BuyerLogRow,
  type LogKind,
  type Tone,
} from "@/lib/admin/buyer-logs";
import { EntityForm, useFormErrors } from "./EntityForm";
import { Field } from "./Field";

export type LogInput = { kind: LogKind; status: string; channel: string; body: string; date: string; followUpOn: string };

type Props = {
  kind: LogKind;
  buyerId: string;
  /** The entry being changed; leave out to add a new one. */
  entry?: BuyerLogRow;
  /** Preselected channel for a new call ("whatsapp" after "Log a WhatsApp"). */
  channel?: string;
  /** addBuyerLog(buyerId, input) for a new entry, or updateBuyerLog(entryId, input) for a change. */
  save: (id: string, input: LogInput) => Promise<ActionResult>;
  onCancel?: () => void;
  onSaved?: () => void;
};

const CHIP_TONES: Record<Tone, string> = {
  slate: "peer-checked:border-slate-500 peer-checked:bg-slate-200",
  sky: "peer-checked:border-sky-600 peer-checked:bg-sky-100 peer-checked:text-sky-950",
  amber: "peer-checked:border-amber-600 peer-checked:bg-amber-100 peer-checked:text-amber-950",
  green: "peer-checked:border-green-700 peer-checked:bg-green-100 peer-checked:text-green-950",
  red: "peer-checked:border-red-600 peer-checked:bg-red-100 peer-checked:text-red-950",
  violet: "peer-checked:border-violet-600 peer-checked:bg-violet-100 peer-checked:text-violet-950",
};

/** A row of big radio chips (easy to tap on a phone), with the message of a failed save. */
function ChipGroup({
  legend,
  name,
  options,
  defaultValue,
}: {
  legend: string;
  name: string;
  options: { value: string; label: string; tone: Tone }[];
  defaultValue: string;
}) {
  const errors = useFormErrors();
  const error = errors[name];
  const errorId = useId();
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="text-sm font-semibold text-slate-800">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative">
            <input
              type="radio"
              name={name}
              value={option.value}
              defaultChecked={option.value === defaultValue}
              aria-invalid={error ? true : undefined}
              className="peer sr-only"
            />
            <span
              className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-navy ${CHIP_TONES[option.tone]}`}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Add (or change) one entry of a buyer's Email log or Call log. */
export function BuyerLogForm({ kind, buyerId, entry, channel, save, onCancel, onSaved }: Props) {
  const action = useCallback(
    async (_previous: ActionResult | null, form: FormData) => {
      const result = await save(entry?.id ?? buyerId, {
        kind,
        status: String(form.get("status") ?? ""),
        channel: String(form.get("channel") ?? ""),
        body: String(form.get("body") ?? ""),
        date: String(form.get("date") ?? ""),
        followUpOn: String(form.get("followUpOn") ?? ""),
      });
      if (result.ok) onSaved?.();
      return result;
    },
    [save, entry?.id, buyerId, kind, onSaved],
  );

  const statusOptions =
    kind === "email"
      ? EMAIL_LOG_STATUSES.map((value) => ({ value, label: EMAIL_LOG_LABELS[value], tone: EMAIL_LOG_TONES[value] }))
      : CALL_LOG_STATUSES.map((value) => ({ value, label: CALL_LOG_LABELS[value], tone: CALL_LOG_TONES[value] }));

  return (
    <EntityForm
      action={action}
      listHref="/admin/buyers"
      submitLabel={entry ? "Save" : kind === "email" ? "Add to email log" : "Add to call log"}
      onCancel={onCancel}
    >
      <div className="space-y-5">
        {kind === "call" ? (
          <ChipGroup
            legend="How"
            name="channel"
            defaultValue={entry?.channel ?? channel ?? "phone"}
            options={CALL_CHANNELS.map((value) => ({ value, label: CALL_CHANNEL_LABELS[value], tone: "sky" as Tone }))}
          />
        ) : null}
        <ChipGroup legend="What happened" name="status" defaultValue={entry?.status ?? (kind === "email" ? "sent" : "")} options={statusOptions} />
        <Field
          label="Note"
          name="body"
          type="textarea"
          rows={3}
          maxLength={LOG_BODY_MAX}
          spellCheck
          defaultValue={entry?.body}
          hint={kind === "email" ? "For example: Sent the price list to the purchase manager." : "For example: Spoke to Ravi, wants samples of 40 kN geogrid."}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Date" name="date" type="date" defaultValue={entry ? istDate(entry.happened_at) : todayIst()} />
          <Field
            label={kind === "call" ? "Call back on (optional)" : "Follow up on (optional)"}
            name="followUpOn"
            type="date"
            defaultValue={entry?.follow_up_on ?? ""}
          />
        </div>
      </div>
    </EntityForm>
  );
}
