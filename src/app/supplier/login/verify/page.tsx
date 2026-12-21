import type { Metadata } from "next";
import Link from "next/link";
import { PortalAuthFrame } from "@/components/portal/PortalAuthFrame";
import { PortalCodeForm } from "@/components/portal/PortalLoginForms";

export const metadata: Metadata = { title: "Enter your code" };

export default function SupplierVerifyPage() {
  return (
    <PortalAuthFrame portalName="Supplier portal" title="Check your email" intro="If this email has supplier portal access, we have sent it a 6-digit code. It works for 15 minutes.">
      <PortalCodeForm kind="supplier" />
      <p className="mt-6 text-sm">
        <Link href="/supplier/login" className="font-semibold text-navy underline underline-offset-4">
          Use a different email
        </Link>
      </p>
    </PortalAuthFrame>
  );
}
