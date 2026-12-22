import Link from "next/link";
import { BROCHURE_HREF, mainNavLinks } from "@/lib/nav";
import type { SiteSettings } from "@/lib/content/types";
import { allFootage } from "@/lib/footage";
import { Logo } from "./Logo";
import { OfficeDetails } from "./OfficeDetails";
import { officeTitle } from "./home/Presence";

type Props = {
  settings: SiteSettings;
  nav: { certifications: boolean; projects: boolean };
};

/** Deep navy footer on every page: the brand, quick links, and both countries' contact details. */
export function Footer({ settings, nav }: Props) {
  const links = [...mainNavLinks(nav), { href: "/quote", label: "Request a quote" }, { href: "/portal/login", label: "Buyer login" }];
  const pictures = allFootage().length > 0;

  return (
    // Bottom padding keeps the last lines clear of the floating quote button.
    <footer className="bg-navy-deep pb-24 pt-14 text-on-navy sm:pb-20 lg:pt-[72px]">
      <div className="container-page grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_1.1fr_1.1fr] lg:gap-12">
        <div className="sm:col-span-2 lg:col-span-1">
          <Logo tone="dark" />
          {settings.tagline ? <p className="mt-4 max-w-xs text-[15px] leading-relaxed">{settings.tagline}</p> : null}
        </div>

        <nav aria-label="Footer">
          <h2 className="text-sm font-semibold text-white">Explore</h2>
          <ul className="mt-3 text-[15px]">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="inline-flex min-h-9 items-center rounded-sm hover:text-white hover:underline">
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <a href={BROCHURE_HREF} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center rounded-sm hover:text-white hover:underline">
                Brochure (PDF)
              </a>
            </li>
          </ul>
        </nav>

        <OfficeDetails
          tone="dark"
          headingLevel={2}
          title={officeTitle("India", settings.indiaAddress)}
          address={settings.indiaAddress}
          phone={settings.indiaPhone}
          whatsapp={settings.indiaWhatsapp}
          email={settings.indiaEmail}
        />
        <OfficeDetails
          tone="dark"
          headingLevel={2}
          title={officeTitle("UAE", settings.uaeAddress)}
          address={settings.uaeAddress}
          phone={settings.uaePhone}
          whatsapp={settings.uaeWhatsapp}
          email={settings.uaeEmail}
        />
      </div>

      <div className="container-page mt-12">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-navy-rule pt-6 text-[13px]">
          <p>&copy; {new Date().getFullYear()} TerraTechBharat. Wholesale supply only.</p>
          {pictures ? (
            <Link href="/credits" className="hover:text-white hover:underline">
              Photo and film credits
            </Link>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
