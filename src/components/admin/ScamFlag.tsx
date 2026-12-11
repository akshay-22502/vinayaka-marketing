import { Field } from "./Field";

// The "Scam company" mark on buyers and suppliers: a red badge in the lists, a red warning on the
// company's page, and the tick box with its reason in the details form. The words carry the
// meaning; the red only helps.

export function ScamBadge() {
  return <span className="inline-block whitespace-nowrap rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white uppercase">Scam</span>;
}

/** The warning at the top of a scam company's page. */
export function ScamWarning({ reason, noun }: { reason: string; noun: "buyer" | "supplier" }) {
  return (
    <div role="alert" className="mt-4 rounded-lg border-2 border-red-600 bg-red-50 px-4 py-3 text-red-900">
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        <ScamBadge /> Marked as a scam company. Do not deal with this {noun}.
      </p>
      {reason.trim() ? <p className="mt-1.5 text-sm whitespace-pre-line [overflow-wrap:anywhere]">{reason}</p> : null}
      {noun === "buyer" ? <p className="mt-1.5 text-sm">Campaign emails skip this buyer.</p> : <p className="mt-1.5 text-sm">Campaign emails skip this supplier.</p>}
    </div>
  );
}

/** The tick box and the reason, in the details form. Posts is_scam=on when ticked and nothing when not. */
export function ScamFields({ isScam, reason }: { isScam: boolean; reason: string }) {
  return (
    <fieldset className="rounded-md border border-red-200 bg-red-50/60 p-4">
      <legend className="sr-only">Scam</legend>
      <div className="flex items-start gap-3">
        <input id="is-scam" type="checkbox" name="is_scam" defaultChecked={isScam} aria-describedby="is-scam-hint" className="mt-0.5 size-5 shrink-0 accent-red-600" />
        <div>
          <label htmlFor="is-scam" className="block text-base font-semibold text-slate-900">
            Mark as scam
          </label>
          <p id="is-scam-hint" className="text-sm text-slate-600">
            Shows a red Scam mark on the lists and this page, and campaign emails skip it.
          </p>
        </div>
      </div>
      <div className="mt-4">
        <Field
          label="Why it is a scam"
          name="scam_reason"
          type="textarea"
          rows={3}
          maxLength={1000}
          defaultValue={reason}
          hint="Optional. For example: lookalike email domain, asks for open-account credit."
        />
      </div>
    </fieldset>
  );
}
