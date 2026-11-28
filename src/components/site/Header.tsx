import Link from "next/link";
import { whatsappHref } from "@/lib/contact";
import { mainNavLinks } from "@/lib/nav";
import { Logo } from "./Logo";
import { MainNav } from "./MainNav";
import { MobileMenu } from "./MobileMenu";
import { WhatsAppIcon } from "./WhatsAppIcon";

type Props = {
  nav: { certifications: boolean; projects: boolean };
  /** The India office WhatsApp number from settings; the link is left out when it is not set. */
  whatsapp: string;
};

/** White header on every page, pinned to the top: logo, main navigation, WhatsApp and Request a quote. */
export function Header({ nav, whatsapp }: Props) {
  const links = mainNavLinks(nav);
  const wa = whatsappHref(whatsapp);

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-white">
      <div className="container-page flex h-16 items-center gap-3 lg:h-[76px] lg:gap-10">
        <Logo priority />
        <MainNav links={links} />
        <div className="ml-auto flex items-center gap-5 lg:ml-0">
          {wa ? (
            <a href={wa} className="hidden items-center gap-1.5 text-sm font-semibold text-navy hover:underline lg:inline-flex">
              <WhatsAppIcon />
              WhatsApp
            </a>
          ) : null}
          <Link href="/quote" className="btn-site btn-site-primary hidden min-h-11 px-[18px] text-sm lg:inline-flex">
            Request a quote
          </Link>
          <MobileMenu links={links} whatsapp={wa} />
        </div>
      </div>
    </header>
  );
}
