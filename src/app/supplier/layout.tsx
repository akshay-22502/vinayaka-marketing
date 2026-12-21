import type { Metadata } from "next";

// Everything under /supplier depends on who is signed in, so none of it may be prerendered or cached.
export const dynamic = "force-dynamic";

// Kept out of search results (robots.txt and an X-Robots-Tag header block /supplier too).
export const metadata: Metadata = {
  title: {
    default: "Supplier portal | TerraTechBharat",
    template: "%s | Supplier portal | TerraTechBharat",
  },
  robots: { index: false, follow: false },
};

export default function SupplierRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
