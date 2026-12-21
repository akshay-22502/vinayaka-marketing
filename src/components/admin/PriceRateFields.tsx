"use client";

import { useId, useMemo, useState } from "react";
import { INCOTERMS } from "@/lib/admin/purchases";
import { portLabel, type PortRow } from "@/lib/admin/ports";
import {
  MAX_RATES_PER_SAVE,
  PRICE_CURRENCIES,
  PRICE_UNITS,
  PRICE_UNIT_LABELS,
  rateErrorKey,
  rateFieldName,
  type PriceCurrency,
  type PriceRateRow,
  type PriceUnit,
} from "@/lib/admin/prices";
import { useFormErrors } from "./EntityForm";
import { Field } from "./Field";
import { Input, Select } from "./QuotationFields";
import type { QuotationProductOption } from "./QuotationFields";

// The price tracker's form: the day, the product and grade, then one or more rates (price,
// currency, per m²/roll/kg/ton, delivery terms and port). "Add another rate" adds a line, so
// "INR 61 FOB Mundra" and "USD 1.15 CIF Khor Fakkan" go in with one save. Editing a saved rate
// shows just that one rate.

type RateLine = { key: number; price: string; currency: PriceCurrency; unit: PriceUnit; incoterm: string; port_id: string; place: string };

type Props = {
  products: QuotationProductOption[];
  ports: PortRow[];
  /** Today in India, the date a new entry starts with. */
  today: string;
  /** A saved rate to edit (one line, no "Add another rate"). */
  rate?: PriceRateRow | null;
};

const INCOTERM_OPTIONS = [{ value: "", label: "Not set" }, ...INCOTERMS.map((value) => ({ value, label: value }))];

export function PriceRateFields({ products, ports, today, rate = null }: Props) {
  const errors = useFormErrors();
  const productFieldId = useId();
  const [productId, setProductId] = useState(rate?.product_id ?? "");
  const [gradeId, setGradeId] = useState(rate?.spec_model_id ?? "");
  const [nextKey, setNextKey] = useState(1);
  const [lines, setLines] = useState<RateLine[]>(() => [
    rate
      ? {
          key: 0,
          price: String(Number(rate.price)),
          currency: rate.currency,
          unit: rate.unit,
          incoterm: rate.incoterm ?? "",
          port_id: rate.port_id ?? "",
          place: rate.port_id ? "" : rate.place,
        }
      : { key: 0, price: "", currency: "INR", unit: "sqm", incoterm: "FOB", port_id: "", place: "" },
  ]);

  const product = products.find((option) => option.id === productId);
  const grades = product?.grades ?? [];

  const productOptions = useMemo(() => {
    const groups = new Map<string, QuotationProductOption[]>();
    for (const option of products) groups.set(option.category, [...(groups.get(option.category) ?? []), option]);
    return groups;
  }, [products]);

  const portOptions = [{ value: "", label: "Another place (type it below)" }, ...ports.map((port) => ({ value: port.id, label: portLabel(port) }))];

  function update(index: number, change: Partial<RateLine>) {
    setLines((current) => current.map((line, at) => (at === index ? { ...line, ...change } : line)));
  }

  function addLine() {
    const last = lines.at(-1);
    setLines((current) => [...current, { key: nextKey, price: "", currency: "USD", unit: last?.unit ?? "sqm", incoterm: "CIF", port_id: "", place: "" }]);
    setNextKey((key) => key + 1);
  }

  return (
    <div className="space-y-5">
      <Field label="Date" name="rate_date" type="date" required defaultValue={rate?.rate_date ?? today} hint="The day this rate is for." />

      <div>
        <div className="flex items-baseline gap-1">
          <label htmlFor={productFieldId} className="text-sm font-semibold text-slate-800">
            Product
          </label>
          <span aria-hidden="true" className="text-sm font-semibold text-red-700">
            *
          </span>
        </div>
        <select
          id={productFieldId}
          name="product_id"
          value={productId}
          onChange={(event) => {
            setProductId(event.target.value);
            setGradeId("");
          }}
          aria-required
          aria-invalid={errors.product_id ? true : undefined}
          className="mt-1.5 block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm aria-[invalid=true]:border-red-600"
        >
          <option value="">Choose a product</option>
          {[...productOptions].map(([category, options]) => (
            <optgroup key={category} label={category || "Other"}>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {errors.product_id ? (
          <p role="alert" className="mt-1.5 text-sm font-medium text-red-700">
            {errors.product_id}
          </p>
        ) : null}
      </div>

      <Select
        label="Grade"
        name="spec_model_id"
        value={gradeId}
        onChange={setGradeId}
        hint={product && grades.length === 0 ? "This product has no grades." : "For example BX3030 for 30/30 kN geogrid."}
        options={[{ value: "", label: product ? "No grade" : "Choose the product first" }, ...grades.map((grade) => ({ value: grade.id, label: grade.code }))]}
      />

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-slate-800">{rate ? "Rate" : "Rates"}</legend>
        {errors.rates ? (
          <p role="alert" className="text-sm font-medium text-red-700">
            {errors.rates}
          </p>
        ) : null}
        {lines.map((line, index) => (
          <div key={line.key} className="rounded-lg border border-slate-200 bg-white p-3" role="group" aria-label={`Rate ${index + 1}`}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Price"
                name={rateFieldName("price")}
                errorKey={rateErrorKey(index, "price")}
                value={line.price}
                onChange={(price) => update(index, { price })}
                inputMode="decimal"
                required
                maxLength={20}
              />
              <Select
                label="Currency"
                name={rateFieldName("currency")}
                errorKey={rateErrorKey(index, "currency")}
                value={line.currency}
                onChange={(currency) => update(index, { currency: currency as PriceCurrency })}
                options={PRICE_CURRENCIES.map((value) => ({ value, label: value }))}
              />
              <Select
                label="Per"
                name={rateFieldName("unit")}
                errorKey={rateErrorKey(index, "unit")}
                value={line.unit}
                onChange={(unit) => update(index, { unit: unit as PriceUnit })}
                options={PRICE_UNITS.map((value) => ({ value, label: PRICE_UNIT_LABELS[value] }))}
              />
              <Select
                label="Terms"
                name={rateFieldName("incoterm")}
                errorKey={rateErrorKey(index, "incoterm")}
                value={line.incoterm}
                onChange={(incoterm) => update(index, { incoterm })}
                options={INCOTERM_OPTIONS}
              />
              <Select
                label="Port"
                name={rateFieldName("port_id")}
                errorKey={rateErrorKey(index, "port_id")}
                value={line.port_id}
                onChange={(port_id) => update(index, { port_id })}
                options={portOptions}
              />
              {line.port_id ? (
                <input type="hidden" name={rateFieldName("place")} value="" />
              ) : (
                <Input
                  label="Place"
                  name={rateFieldName("place")}
                  errorKey={rateErrorKey(index, "place")}
                  value={line.place}
                  onChange={(place) => update(index, { place })}
                  maxLength={120}
                  placeholder="For example Ahmedabad"
                />
              )}
            </div>
            {lines.length > 1 ? (
              <button
                type="button"
                onClick={() => setLines((current) => current.filter((_, at) => at !== index))}
                className="mt-2 inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
              >
                Remove this rate
              </button>
            ) : null}
          </div>
        ))}
        {!rate && lines.length < MAX_RATES_PER_SAVE ? (
          <button
            type="button"
            onClick={addLine}
            className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-navy hover:bg-slate-50"
          >
            + Add another rate
          </button>
        ) : null}
      </fieldset>

      <Field label="Notes" name="notes" type="textarea" rows={2} maxLength={500} defaultValue={rate?.notes} hint="Optional. For example: full container only, valid till Friday." />
    </div>
  );
}
