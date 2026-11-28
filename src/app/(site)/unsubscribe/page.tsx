import type { Metadata } from "next";
import { UnsubscribeForm } from "./UnsubscribeForm";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
};

/** Where the unsubscribe link in a campaign email leads. Static: the token is read in the browser. */
export default function UnsubscribePage() {
  return (
    <div className="container-page max-w-xl py-12 sm:py-16">
      <h1 className="text-3xl font-bold tracking-tight text-navy">Unsubscribe</h1>
      <p className="mt-3 text-slate-700">Stop receiving TerraTechBharat emails about our geosynthetics. You can still contact us any time.</p>
      <UnsubscribeForm />
    </div>
  );
}
