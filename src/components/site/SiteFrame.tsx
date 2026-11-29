import { env } from "@/lib/env";
import { getNavVisibility, getSiteSettings } from "@/lib/content/queries";
import { Footer } from "./Footer";
import { GoogleAnalytics } from "./GoogleAnalytics";
import { Header } from "./Header";
import { QuoteFab } from "./QuoteFab";
import { ScrollReveal } from "./ScrollReveal";
import { SourceCapture } from "./SourceCapture";

/**
 * What every public page sits in: skip link, header, the page, footer and the floating quote button,
 * the scroll animations, plus the Google Analytics tag when a Measurement ID is set (so the admin area never loads it).
 */
export async function SiteFrame({ children }: { children: React.ReactNode }) {
  const [settings, nav] = await Promise.all([getSiteSettings(), getNavVisibility()]);
  const gaId = env.GA_MEASUREMENT_ID;

  return (
    <div className="site flex min-h-screen flex-col font-site">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <Header nav={nav} whatsapp={settings.indiaWhatsapp} />
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <Footer settings={settings} nav={nav} />
      <QuoteFab />
      <ScrollReveal />
      <SourceCapture />
      {gaId ? <GoogleAnalytics measurementId={gaId} /> : null}
    </div>
  );
}
