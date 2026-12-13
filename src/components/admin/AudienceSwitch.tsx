"use client";

import { useState, type ReactNode } from "react";

/**
 * The "Send to" choice of a campaign form and the fields that depend on it: only the buyer fields
 * (country, statuses, ...) or only the supplier fields (supplier country) show, to match the
 * choice. The choice is the `audience` select inside `children`; a change there bubbles up here.
 * Hidden fields stay in the form, and the server ignores the ones that do not apply.
 */
export function AudienceSwitch({
  initial,
  children,
  buyerFields,
  supplierFields,
}: {
  initial: string;
  children: ReactNode;
  buyerFields: ReactNode;
  supplierFields: ReactNode;
}) {
  const [audience, setAudience] = useState(initial);
  return (
    <>
      <div
        onChange={(event) => {
          const target = event.target as unknown as HTMLSelectElement;
          if (target.name === "audience") setAudience(target.value);
        }}
      >
        {children}
      </div>
      <div hidden={audience === "suppliers"} className="space-y-6">
        {buyerFields}
      </div>
      <div hidden={audience !== "suppliers"} className="space-y-6">
        {supplierFields}
      </div>
    </>
  );
}
