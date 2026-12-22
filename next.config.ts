import type { NextConfig } from "next";

/**
 * Lets next/image load photos from the Supabase public-media bucket. The host
 * comes from NEXT_PUBLIC_SUPABASE_URL (127.0.0.1:54321 locally, the project
 * URL in production), which Next has loaded from the env files by this point.
 */
function supabaseImagePatterns(): NonNullable<NextConfig["images"]>["remotePatterns"] {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return [];
  const { protocol, hostname, port } = new URL(raw);
  return [
    {
      protocol: protocol === "http:" ? "http" : "https",
      hostname,
      port,
      pathname: "/storage/v1/object/public/**",
    },
  ];
}

const PDF_FONTS = ["./node_modules/pdfkit/js/standard-fonts/**", "./node_modules/pdfkit/js/data/**"];

const nextConfig: NextConfig = {
  images: { remotePatterns: supabaseImagePatterns() },
  // The quotation PDF renderer (Admin > Quote maker) runs as plain Node code; bundling it breaks
  // its font and image loading.
  serverExternalPackages: ["@react-pdf/renderer"],
  // pdfkit loads the PDF standard fonts (Helvetica) with a require() the file tracer cannot follow,
  // so on Vercel they were missing and the PDF never rendered. Ship them with the PDF route.
  // Emails from a buyer's page and Inbox replies can attach a quotation PDF, made in the page's own
  // function, so those pages need the fonts too.
  outputFileTracingIncludes: {
    "/admin/quotations/[id]/pdf": PDF_FONTS,
    "/admin/buyers/[id]/email": PDF_FONTS,
    "/admin/quotations/[id]/email": PDF_FONTS,
    "/admin/inbox/[folder]/[uid]": PDF_FONTS,
    "/portal/quotes/[id]/pdf": PDF_FONTS,
  },
  async headers() {
    return [
      {
        // No other site may put our pages in a frame (clickjacking; the admin login most of all).
        // This only limits who may frame us: our own pages can still embed the Turnstile iframe.
        // X-Frame-Options is the same rule for browsers that predate frame-ancestors.
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        // Films and ground textures change only with a deploy under a new name or a redraw, so a day
        // fresh and a week stale is safe and spares repeat visitors the round trips.
        source: "/:dir(footage|ground)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        // The admin area (login included) must never show up in search results.
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        // The buyer portal too.
        source: "/portal/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        // And the supplier portal.
        source: "/supplier/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
