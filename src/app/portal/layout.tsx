import type { Metadata } from "next";

// Everything under /portal depends on who is signed in, so none of it may be prerendered or cached.
export const dynamic = "force-dynamic";

// Kept out of search results (robots.txt and an X-Robots-Tag header block /portal too).
export const metadata: Metadata = {
  title: {
    default: "Buyer portal | TerraTechBharat",
    template: "%s | Buyer portal | TerraTechBharat",
  },
  robots: { index: false, follow: false },
};

export default function PortalRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
