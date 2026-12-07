"use client";

import { useState } from "react";
import { answerQuote } from "@/app/portal/(member)/quotes/actions";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";

/** Accept the quotation, or ask for changes with a comment. */
export function QuoteAnswerForm({ id }: { id: string }) {
  const [answer, setAnswer] = useState<"accept" | "changes">("accept");
  return (
    <EntityForm action={answerQuote} id={id} listHref="/portal/quotes" submitLabel={answer === "accept" ? "Accept quotation" : "Send my changes"}>
      <div className="space-y-5">
        <fieldset>
          <legend className="text-sm font-semibold text-slate-800">Your answer</legend>
          <div className="mt-2 space-y-1">
            {(
              [
                ["accept", "Accept this quotation"],
                ["changes", "Ask for changes"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex min-h-11 items-center gap-2 text-base text-slate-900">
                <input type="radio" name="answer" value={value} checked={answer === value} onChange={() => setAnswer(value)} className="h-5 w-5" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          label={answer === "accept" ? "Comment (optional)" : "What should we change?"}
          name="comment"
          type="textarea"
          rows={4}
          maxLength={2000}
          hint={answer === "accept" ? "For example your PO number or when you need delivery. We confirm the order with you before production." : "For example the quantity, grade, port or payment terms."}
        />
      </div>
    </EntityForm>
  );
}
