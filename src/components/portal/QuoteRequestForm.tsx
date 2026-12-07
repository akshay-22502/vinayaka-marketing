"use client";

import { useState } from "react";
import { requestQuote } from "@/app/portal/(member)/quotes/request/actions";
import { EntityForm, useFormErrors } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { OTHER_LOCATION } from "@/lib/portal/requests";

type Option = { value: string; label: string };

type Props = {
  categories: Option[];
  locations: Option[];
  defaultLocation: string;
  fromQuotationId: string;
  fromQuoteNumber: string | null;
  details: string;
};

function CategoryChoices({ categories }: { categories: Option[] }) {
  const error = useFormErrors().categories;
  return (
    <fieldset aria-describedby={error ? "categories-error" : undefined}>
      <legend className="text-sm font-semibold text-slate-800">Products</legend>
      <div className="mt-2 grid gap-1 sm:grid-cols-2">
        {categories.map((category) => (
          <label key={category.value} className="flex min-h-11 items-center gap-2 text-base text-slate-900">
            <input type="checkbox" name="categories" value={category.value} className="h-5 w-5" />
            {category.label}
          </label>
        ))}
      </div>
      {error ? (
        <p id="categories-error" className="mt-1 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** The portal's "Ask for a quote" form. The company and its contact details are filled in by the server. */
export function QuoteRequestForm({ categories, locations, defaultLocation, fromQuotationId, fromQuoteNumber, details }: Props) {
  const [location, setLocation] = useState(defaultLocation);
  return (
    <EntityForm action={requestQuote} listHref="/portal/quotes" submitLabel="Send request">
      <div className="space-y-6">
        {fromQuotationId ? <input type="hidden" name="from_quotation_id" value={fromQuotationId} /> : null}
        {fromQuoteNumber ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800">
            Asking again for the products of quotation <strong>{fromQuoteNumber}</strong>. Change anything below before you send.
          </p>
        ) : (
          <CategoryChoices categories={categories} />
        )}
        <Field
          label="What do you need?"
          name="message"
          type="textarea"
          rows={5}
          maxLength={5000}
          defaultValue={details}
          hint="Grades, sizes and quantities, for example: Biaxial geogrid 30/30 kN, 20,000 m². Or describe the project and we suggest the products."
        />
        <Field label="Total quantity (optional)" name="quantity" maxLength={200} hint="For example: 2 containers, or 50,000 m²." />
        <div>
          <label htmlFor="request-location" className="text-sm font-semibold text-slate-800">
            Deliver to
          </label>
          <select
            id="request-location"
            name="location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            className="mt-1.5 block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm"
          >
            <option value="">Not decided yet</option>
            {locations.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
            <option value={OTHER_LOCATION}>Somewhere else</option>
          </select>
          {locations.length === 0 ? <p className="mt-1 text-sm text-slate-600">An Owner can save your ports and sites on the Company page.</p> : null}
        </div>
        {location === OTHER_LOCATION ? <Field label="Port or site" name="other_location" maxLength={200} hint="For example: Mombasa port, Kenya." /> : null}
        <Field label="Needed by (optional)" name="needed_by" maxLength={100} hint="For example: March 2027, or as soon as possible." />
      </div>
    </EntityForm>
  );
}
