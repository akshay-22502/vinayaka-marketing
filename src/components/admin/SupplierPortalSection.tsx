import Link from "next/link";
import {
  removeSupplierLogin,
  removeSupplierProduct,
  resendSupplierInvite,
  restoreSupplierProduct,
  saveSupplierProductNote,
  saveSupplierRateAsAdmin,
} from "@/app/admin/(protected)/suppliers/portal-actions";
import { SupplierRateForm } from "@/components/supplier-portal/SupplierRateForm";
import { changeText } from "@/lib/admin/prices";
import { formatDateTimeIst } from "@/lib/format";
import { PORTAL_MEMBER_STATUS_LABELS, type PortalMemberStatus } from "@/lib/portal/roles";
import {
  STALE_AFTER_DAYS,
  ageInWords,
  daysSince,
  enteredByText,
  priceChange,
  supplierPriceText,
  supplierProductName,
  supplierTermsText,
  type SupplierProductRow,
  type SupplierRateRow,
} from "@/lib/supplier-portal/rates";
import { AddSupplierProductForm } from "./AddSupplierProductForm";
import { SupplierLoginForm } from "./SupplierLoginForm";

export type SupplierLoginCard = {
  id: string;
  email: string;
  name: string;
  status: PortalMemberStatus;
  invited_at: string;
  last_sign_in_at: string | null;
};

export const SUPPLIER_LOGIN_COLUMNS = "id, email, name, status, invited_at, last_sign_in_at";

const NOTES: Record<string, { text: string; good: boolean }> = {
  removed: { text: "Login removed. They can no longer open the supplier portal.", good: true },
  sent: { text: "Invite emailed again.", good: true },
  "product-removed": { text: "Product taken off the list. Its prices stay in the history.", good: true },
  "product-restored": { text: "Product is back on the list.", good: true },
  note: { text: "Note saved.", good: true },
  failed: { text: "That did not work. Please try again.", good: false },
  "email-failed": { text: "The invite email could not be sent. Please try again in a minute.", good: false },
  limit: { text: "Too many invites in an hour. Please wait a little and try again.", good: false },
};

const smallButton =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-navy hover:bg-slate-50";
const summaryButton = "inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-navy underline underline-offset-4";

function Note({ note }: { note?: string }) {
  const shown = note ? NOTES[note] : undefined;
  if (!shown) return null;
  return (
    <p
      role="status"
      className={`mt-3 rounded-md border px-4 py-3 text-sm font-medium ${shown.good ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-800"}`}
    >
      {shown.text}
    </p>
  );
}

/** "Supplier portal logins": who at this supplier can sign in at /supplier, and the form to add one. */
export function SupplierLoginsSection({
  supplierId,
  logins,
  people,
  note,
  editable,
}: {
  supplierId: string;
  logins: SupplierLoginCard[];
  people: { id: string; label: string }[];
  note?: string;
  editable: boolean;
}) {
  return (
    <section aria-labelledby="supplier-portal-heading" className="mt-10 max-w-2xl scroll-mt-6">
      <h2 id="supplier-portal-heading" className="text-lg font-semibold text-navy">
        Supplier portal logins
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        People here sign in at /supplier with a code emailed from info@terratechbharat.com, and can only update this supplier&apos;s prices.
      </p>
      <Note note={note && !note.startsWith("product") && note !== "note" ? note : undefined} />

      {logins.length === 0 ? (
        <p className="mt-3 text-slate-600">Nobody at this supplier has a login yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
          {logins.map((login) => (
            <li key={login.id} className="py-4">
              <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{login.name || login.email}</p>
              {login.name ? <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">{login.email}</p> : null}
              <p className="mt-1 text-sm text-slate-600">
                {PORTAL_MEMBER_STATUS_LABELS[login.status]}
                {login.last_sign_in_at ? ` · Last signed in ${formatDateTimeIst(login.last_sign_in_at)}` : ` · Invited ${formatDateTimeIst(login.invited_at)}`}
              </p>
              {editable ? (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <form action={resendSupplierInvite}>
                    <input type="hidden" name="id" value={login.id} />
                    <button type="submit" className={smallButton}>
                      {login.status === "removed" ? "Give login again" : "Send invite again"}
                    </button>
                  </form>
                  {login.status !== "removed" ? (
                    <form action={removeSupplierLogin}>
                      <input type="hidden" name="id" value={login.id} />
                      <button type="submit" className={`${smallButton} text-red-700`}>
                        Remove login
                      </button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {editable ? (
        <>
          <h3 className="mt-6 font-semibold text-slate-900">Give someone a login</h3>
          <div className="mt-3">
            <SupplierLoginForm supplierId={supplierId} people={people} />
          </div>
        </>
      ) : null}
    </section>
  );
}

/**
 * "Products and prices": the products this supplier offers us, each with its current price, when
 * and by whom it was last updated, and the change from the price before.
 */
export function SupplierProductsSection({
  supplierId,
  products,
  rates,
  items,
  note,
  editable,
}: {
  supplierId: string;
  products: SupplierProductRow[];
  /** Rates by supplier product id, newest first. */
  rates: Map<string, SupplierRateRow[]>;
  items: { value: string; label: string }[];
  note?: string;
  editable: boolean;
}) {
  const active = products.filter((p) => p.active);
  const removed = products.filter((p) => !p.active);
  const now = new Date();
  return (
    <section aria-labelledby="supplier-products-heading" className="mt-10 max-w-3xl scroll-mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="supplier-products-heading" className="text-lg font-semibold text-navy">
          Products and prices
        </h2>
        <Link href={`/admin/suppliers/${supplierId}/history`} className="text-sm font-semibold text-navy underline underline-offset-4">
          Full history
        </Link>
      </div>
      <p className="mt-1 text-sm text-slate-600">The products this supplier offers us. Their people see these in the supplier portal and keep the prices up to date.</p>
      <Note note={note && (note.startsWith("product") || note === "note" || note === "failed") ? note : undefined} />

      {active.length === 0 ? (
        <p className="mt-3 text-slate-600">No products on this supplier&apos;s list yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {active.map((product) => {
            const history = rates.get(product.id) ?? [];
            const latest = history[0];
            const change = latest ? priceChange(latest, history[1]) : null;
            const stale = latest ? daysSince(latest.created_at, now) > STALE_AFTER_DAYS : false;
            return (
              <li key={product.id} className="p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{supplierProductName(product)}</p>
                    {product.notes ? <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">{product.notes}</p> : null}
                  </div>
                  <div className="min-w-0 text-sm sm:text-right">
                    {latest ? (
                      <>
                        <p>
                          <span className="text-base font-semibold text-slate-900">{supplierPriceText(latest)}</span>
                          {change !== null && change !== 0 ? (
                            <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-800">
                              {change > 0 ? "▲ " : "▼ "}
                              {changeText(change, latest.currency)}
                            </span>
                          ) : null}
                        </p>
                        {supplierTermsText(latest) ? <p className="text-slate-700">{supplierTermsText(latest)}</p> : null}
                      </>
                    ) : (
                      <p className="text-slate-600">No price yet</p>
                    )}
                  </div>
                </div>
                {latest ? (
                  <p className="mt-1 text-sm text-slate-600 [overflow-wrap:anywhere]">
                    Last updated <span className={stale ? "font-semibold text-red-700" : "font-semibold text-slate-900"}>{ageInWords(latest.created_at, now).toLowerCase()}</span> ·{" "}
                    {formatDateTimeIst(latest.created_at)} · by {enteredByText(latest)}
                    {history.length > 1 ? ` · ${history.length} prices so far` : ""}
                  </p>
                ) : null}
                {latest?.notes ? <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">{latest.notes}</p> : null}
                {editable ? (
                  <div className="mt-1 flex flex-wrap gap-x-4">
                    <details className="w-full">
                      <summary className={summaryButton}>Enter a price</summary>
                      <div className="mt-2">
                        <SupplierRateForm action={saveSupplierRateAsAdmin} supplierProductId={product.id} latest={latest ?? null} listHref={`/admin/suppliers/${supplierId}`} />
                      </div>
                    </details>
                    <details className="w-full">
                      <summary className={summaryButton}>Change note or take off the list</summary>
                      <div className="mt-2 space-y-4">
                        <form action={saveSupplierProductNote} className="space-y-2">
                          <input type="hidden" name="id" value={product.id} />
                          <label className="block text-sm font-semibold text-slate-800">
                            Note for the supplier
                            <textarea name="notes" rows={2} maxLength={500} defaultValue={product.notes} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1 font-normal" />
                          </label>
                          <button type="submit" className={smallButton}>
                            Save note
                          </button>
                        </form>
                        <form action={removeSupplierProduct}>
                          <input type="hidden" name="id" value={product.id} />
                          <button type="submit" className={`${smallButton} text-red-700`}>
                            Take off the list
                          </button>
                        </form>
                      </div>
                    </details>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {removed.length > 0 ? (
        <details className="mt-4">
          <summary className={summaryButton}>Taken off the list ({removed.length})</summary>
          <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200 text-sm">
            {removed.map((product) => (
              <li key={product.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="[overflow-wrap:anywhere]">{supplierProductName(product)}</span>
                {editable ? (
                  <form action={restoreSupplierProduct}>
                    <input type="hidden" name="id" value={product.id} />
                    <button type="submit" className={smallButton}>
                      Put back
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {editable ? (
        <>
          <h3 className="mt-6 font-semibold text-slate-900">Add a product</h3>
          <div className="mt-3 max-w-2xl">
            <AddSupplierProductForm supplierId={supplierId} items={items} />
          </div>
        </>
      ) : null}
    </section>
  );
}
