"use client";

import { useId, useMemo, useState } from "react";
import {
  DEFAULT_TERMS,
  DELIVERY_TERM_SUGGESTIONS,
  INCOTERM_LABELS,
  PAYMENT_TERM_SUGGESTIONS,
  QUOTATION_CURRENCIES,
  QUOTATION_CURRENCY_NAMES,
  QUOTATION_STATUSES,
  QUOTATION_STATUS_LABELS,
  amountInWords,
  moneyText,
  quotationSums,
  taxLabel,
  type QuotationCurrency,
  type QuotationRow,
} from "@/lib/admin/quotations";
import { INCOTERMS } from "@/lib/admin/purchases";
import { portLabel, portsFor, type PortRow } from "@/lib/admin/ports";
import { useFormErrors } from "./EntityForm";
import { Field, controlClass } from "./Field";

// The quote maker's form: company (picked from the buyers or typed), product and grade, quantity,
// price, payment terms and the rest. Picking a buyer fills in their contact details; the total is
// worked out as you type, so it can be checked on the phone before the PDF is made.

export type QuotationBuyerOption = {
  id: string;
  company: string;
  contact_person: string;
  email: string;
  phone: string;
  address: string;
  /** "Ahmedabad, India": shown beside the name in the list. */
  place: string;
  /** The currency a quotation to this buyer usually is in. */
  currency: QuotationCurrency;
};

export type QuotationProductOption = { id: string; name: string; category: string; grades: { id: string; code: string }[] };

type Props = {
  quote: QuotationRow | null;
  buyers: QuotationBuyerOption[];
  products: QuotationProductOption[];
  ports: PortRow[];
  /** Today and the default "valid until" for a new quotation (India time). */
  today: string;
  validUntil: string;
  /** For a new quotation started from a buyer's page: that buyer, already picked. */
  initialBuyer?: QuotationBuyerOption | null;
};

const text = (value: number | string | null | undefined) => (value === null || value === undefined ? "" : String(value));

/** Label, required mark and hint, laid out like Field's. */
function FieldLabel({ id, label, required, hint }: { id: string; label: string; required?: boolean; hint?: string }) {
  return (
    <>
      <div className="flex items-baseline gap-1">
        <label htmlFor={id} className="text-sm font-semibold text-slate-800">
          {label}
        </label>
        {required ? (
          <span aria-hidden="true" className="text-sm font-semibold text-red-700">
            *
          </span>
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-slate-600">
          {hint}
        </p>
      ) : null}
    </>
  );
}

/** A controlled text input with the same look, label, hint and error as Field. */
function Input({
  label,
  name,
  value,
  onChange,
  hint,
  required,
  inputMode,
  type = "text",
  list,
  maxLength,
  placeholder,
  autoComplete = "off",
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  required?: boolean;
  inputMode?: "decimal" | "text" | "email" | "tel";
  type?: "text" | "email" | "tel";
  list?: string;
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
}) {
  const errors = useFormErrors();
  const error = errors[name];
  const id = useId();
  return (
    <div>
      <FieldLabel id={id} label={label} required={required} hint={hint} />
      <input
        id={id}
        name={name}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputMode={inputMode}
        list={list}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined}
        className={controlClass}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Select({
  label,
  name,
  value,
  onChange,
  options,
  hint,
  required,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  hint?: string;
  required?: boolean;
}) {
  const errors = useFormErrors();
  const error = errors[name];
  const id = useId();
  return (
    <div>
      <FieldLabel id={id} label={label} required={required} hint={hint} />
      <select
        id={id}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined}
        className={controlClass}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The ports to pick from, plus the saved one if it has since been deleted from Ports. */
function portOptions(list: PortRow[], savedId: string | null, savedName: string): { value: string; label: string }[] {
  const options = [{ value: "", label: "None" }, ...list.map((port) => ({ value: port.id, label: port.code ? `${portLabel(port)} (${port.code})` : portLabel(port) }))];
  if (savedId && !list.some((port) => port.id === savedId)) options.push({ value: savedId, label: savedName || "Saved port" });
  return options;
}

const section = "space-y-5 rounded-lg border border-slate-200 bg-white p-4 sm:p-5";
const legend = "text-base font-semibold text-navy";

export function QuotationFields({ quote, buyers, products, ports, today, validUntil, initialBuyer = null }: Props) {
  const listId = useId();
  const start = quote ?? (initialBuyer ? { ...initialBuyer, buyer_id: initialBuyer.id, contact_person: initialBuyer.contact_person } : null);
  const [buyerId, setBuyerId] = useState(start?.buyer_id ?? "");
  const [company, setCompany] = useState(start?.company ?? "");
  const [contact, setContact] = useState(start?.contact_person ?? "");
  const [email, setEmail] = useState(start?.email ?? "");
  const [phone, setPhone] = useState(start?.phone ?? "");
  const [address, setAddress] = useState(start?.address ?? "");

  const [productId, setProductId] = useState(quote?.product_id ?? "");
  const [gradeId, setGradeId] = useState(quote?.spec_model_id ?? "");
  const [currency, setCurrency] = useState<QuotationCurrency>(quote?.currency ?? initialBuyer?.currency ?? "INR");
  const [quantity, setQuantity] = useState(text(quote?.quantity_sqm));
  const [price, setPrice] = useState(text(quote?.price_per_sqm));
  const [tax, setTax] = useState(text(quote?.tax_percent));
  const [payment, setPayment] = useState(quote?.payment_terms ?? "");
  const [delivery, setDelivery] = useState(quote?.delivery_terms ?? "");
  const [incoterm, setIncoterm] = useState<string>(quote?.incoterm ?? "");
  const [loadingPort, setLoadingPort] = useState(quote?.port_of_loading_id ?? "");
  const [dischargePort, setDischargePort] = useState(quote?.port_of_discharge_id ?? "");

  const byName = useMemo(() => {
    const map = new Map<string, QuotationBuyerOption>();
    for (const buyer of buyers) {
      const key = buyer.company.trim().toLowerCase();
      if (!map.has(key)) map.set(key, buyer);
    }
    return map;
  }, [buyers]);
  const linkedBuyer = buyers.find((buyer) => buyer.id === buyerId) ?? null;

  function onCompany(value: string) {
    setCompany(value);
    const match = byName.get(value.trim().toLowerCase());
    if (match && match.id !== buyerId) {
      // A buyer was picked: fill in their details (they can still be changed for this quotation).
      setBuyerId(match.id);
      setContact(match.contact_person);
      setEmail(match.email);
      setPhone(match.phone);
      setAddress(match.address);
      if (!quote) setCurrency(match.currency);
    } else if (!match && buyerId) {
      setBuyerId("");
    }
  }

  const product = products.find((entry) => entry.id === productId) ?? null;
  const grades = product?.grades ?? [];

  const quantityNumber = Number(quantity.replace(/[\s,]/g, ""));
  const priceNumber = Number(price.replace(/[\s,]/g, ""));
  const taxNumber = tax.trim() === "" ? null : Number(tax.replace(/[\s,]/g, ""));
  const canTotal = quantity.trim() !== "" && price.trim() !== "" && Number.isFinite(quantityNumber) && Number.isFinite(priceNumber) && (taxNumber === null || Number.isFinite(taxNumber));
  const sums = canTotal ? quotationSums({ quantity_sqm: quantityNumber, price_per_sqm: priceNumber, tax_percent: taxNumber }) : null;

  return (
    <div className="space-y-6">
      <fieldset className={section}>
        <legend className={legend}>1. Company</legend>
        <input type="hidden" name="buyer_id" value={buyerId} />
        <Input
          label="Company"
          name="company"
          value={company}
          onChange={onCompany}
          required
          maxLength={200}
          list={listId}
          hint={linkedBuyer ? `Linked to ${linkedBuyer.company} in Buyers. Details below are filled in from there.` : "Start typing to pick one of your buyers, or type a new company."}
        />
        <datalist id={listId}>
          {buyers.map((buyer) => (
            <option key={buyer.id} value={buyer.company}>
              {buyer.place}
            </option>
          ))}
        </datalist>
        <details className="rounded-md border border-slate-200">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-slate-800">
            Contact details on the quotation{contact || email || phone ? `: ${[contact, email || phone].filter(Boolean).join(", ")}` : ""}
          </summary>
          <div className="space-y-4 border-t border-slate-200 p-3">
            <Input label="Contact person" name="contact_person" value={contact} onChange={setContact} maxLength={200} autoComplete="off" />
            <Input label="Email" name="email" type="email" inputMode="email" value={email} onChange={setEmail} maxLength={254} />
            <Input label="Phone" name="phone" type="tel" inputMode="tel" value={phone} onChange={setPhone} maxLength={100} />
            <div>
              <label htmlFor={`${listId}-address`} className="block text-sm font-semibold text-slate-800">
                Address
              </label>
              <textarea id={`${listId}-address`} name="address" rows={3} maxLength={500} value={address} onChange={(event) => setAddress(event.target.value)} className={controlClass} />
            </div>
          </div>
        </details>
      </fieldset>

      <fieldset className={section}>
        <legend className={legend}>2. Product</legend>
        <Select
          label="Product"
          name="product_id"
          required
          value={productId}
          onChange={(value) => {
            setProductId(value);
            setGradeId("");
          }}
          options={[{ value: "", label: "Choose a product" }, ...products.map((entry) => ({ value: entry.id, label: `${entry.name} (${entry.category})` }))]}
          hint="Its description and applications go on the PDF."
        />
        {grades.length > 0 ? (
          <Select
            label="Grade"
            name="spec_model_id"
            value={gradeId}
            onChange={setGradeId}
            options={[{ value: "", label: "No grade (no specification table)" }, ...grades.map((grade) => ({ value: grade.id, label: grade.code }))]}
            hint="Optional. The grade's specification table goes on the PDF."
          />
        ) : (
          <input type="hidden" name="spec_model_id" value="" />
        )}
        <Field
          label="Size and details"
          name="specification"
          type="textarea"
          rows={2}
          maxLength={1000}
          defaultValue={quote?.specification}
          hint="Optional. For example: black, smooth, rolls 7 m × 100 m."
        />
      </fieldset>

      <fieldset className={section}>
        <legend className={legend}>3. Quantity and price</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="How many m²" name="quantity_sqm" value={quantity} onChange={setQuantity} required inputMode="decimal" maxLength={20} placeholder="for example 25000" />
          <Input label={`Price per m² (${currency})`} name="price_per_sqm" value={price} onChange={setPrice} required inputMode="decimal" maxLength={20} placeholder="for example 68.50" />
          <Select
            label="Currency"
            name="currency"
            value={currency}
            onChange={(value) => setCurrency(value as QuotationCurrency)}
            options={QUOTATION_CURRENCIES.map((value) => ({ value, label: QUOTATION_CURRENCY_NAMES[value] }))}
          />
          <Input
            label={currency === "INR" ? "GST %" : "VAT %"}
            name="tax_percent"
            value={tax}
            onChange={setTax}
            inputMode="decimal"
            maxLength={6}
            placeholder={currency === "INR" ? "for example 18" : "for example 5"}
            hint="Optional. Leave empty to quote before tax."
          />
        </div>
        <div aria-live="polite" className="rounded-md bg-slate-50 p-3 text-sm text-slate-800">
          {sums ? (
            <>
              {sums.tax !== null ? (
                <>
                  <p className="flex justify-between gap-3">
                    <span>Amount</span>
                    <span className="tabular-nums">{moneyText(sums.amount, currency)}</span>
                  </p>
                  <p className="flex justify-between gap-3">
                    <span>{taxLabel(currency, taxNumber ?? 0)}</span>
                    <span className="tabular-nums">{moneyText(sums.tax, currency)}</span>
                  </p>
                </>
              ) : null}
              <p className="flex justify-between gap-3 text-base font-bold text-navy">
                <span>{sums.tax !== null ? "Total" : "Total before tax"}</span>
                <span className="tabular-nums">{moneyText(sums.total, currency)}</span>
              </p>
              <p className="mt-1 text-xs text-slate-600">{amountInWords(sums.total, currency)}</p>
            </>
          ) : (
            <p>The total shows here once the quantity and price are filled in.</p>
          )}
        </div>
      </fieldset>

      <fieldset className={section}>
        <legend className={legend}>4. Shipping and timing</legend>
        <Select
          label="Incoterm"
          name="incoterm"
          value={incoterm}
          onChange={setIncoterm}
          options={[{ value: "", label: "None" }, ...INCOTERMS.map((value) => ({ value, label: INCOTERM_LABELS[value] }))]}
          hint="Optional. Shown on the PDF with its port, for example CIF Mombasa, Kenya."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Port of loading (from)"
            name="port_of_loading_id"
            value={loadingPort}
            onChange={setLoadingPort}
            options={portOptions(portsFor(ports, "loading"), quote?.port_of_loading_id ?? null, quote?.port_of_loading ?? "")}
          />
          <Select
            label="Port of discharge (to)"
            name="port_of_discharge_id"
            value={dischargePort}
            onChange={setDischargePort}
            options={portOptions(portsFor(ports, "discharge"), quote?.port_of_discharge_id ?? null, quote?.port_of_discharge ?? "")}
          />
        </div>
        <p className="text-sm text-slate-600">
          Missing a port? Add it in{" "}
          <a href="/admin/ports" className="font-semibold text-navy underline underline-offset-4">
            Ports
          </a>
          .
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Production time" name="production_time" maxLength={200} defaultValue={quote?.production_time} hint="Optional. For example: 15-20 days after advance payment." />
          <Field label="Delivery time" name="delivery_time" maxLength={200} defaultValue={quote?.delivery_time} hint="Optional. For example: 18-22 days by sea to the port." />
        </div>
        <Input label="Other delivery terms" name="delivery_terms" value={delivery} onChange={setDelivery} maxLength={300} list={`${listId}-delivery`} hint="Optional. For example: Delivered to site." />
        <datalist id={`${listId}-delivery`}>
          {DELIVERY_TERM_SUGGESTIONS.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      </fieldset>

      <fieldset className={section}>
        <legend className={legend}>5. Payment and terms</legend>
        <Input
          label="Payment terms"
          name="payment_terms"
          value={payment}
          onChange={setPayment}
          required
          maxLength={300}
          list={`${listId}-payment`}
          hint="Pick one or type your own."
        />
        <datalist id={`${listId}-payment`}>
          {PAYMENT_TERM_SUGGESTIONS.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Quotation date" name="quote_date" type="date" required defaultValue={quote?.quote_date ?? today} />
          <Field label="Valid until" name="valid_until" type="date" defaultValue={quote ? quote.valid_until : validUntil} />
        </div>
        <Field
          label="Terms and conditions"
          name="terms"
          type="textarea"
          rows={6}
          maxLength={4000}
          spellCheck
          defaultValue={quote ? quote.terms : DEFAULT_TERMS}
          hint="One term per line. They are numbered on the PDF."
        />
      </fieldset>

      <fieldset className={section}>
        <legend className={legend}>6. For you only</legend>
        <Field
          label="Status"
          name="status"
          type="select"
          options={QUOTATION_STATUSES.map((value) => ({ value, label: QUOTATION_STATUS_LABELS[value] }))}
          defaultValue={quote?.status ?? "draft"}
        />
        <Field label="Private notes" name="notes" type="textarea" rows={3} maxLength={5000} spellCheck defaultValue={quote?.notes} hint="Never printed on the PDF." />
      </fieldset>
    </div>
  );
}
