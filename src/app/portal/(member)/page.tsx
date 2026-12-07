import type { Metadata } from "next";
import Link from "next/link";
import { getSiteSettings } from "@/lib/content/queries";
import { mailtoHref, telHref, whatsappHref } from "@/lib/contact";
import { PORTAL_ROLE_HINTS, PORTAL_ROLE_LABELS } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";

export const metadata: Metadata = { title: "Home" };

const READY = [
  { href: "/portal/quotes", title: "Quotations", text: "Every quotation we send you, with the PDF. Accept it or ask for changes." },
  { href: "/portal/company", title: "Company and delivery", text: "Your company details, tax number and the ports or sites you want delivery to." },
  { href: "/portal/team", title: "Team", text: "The colleagues who can use this portal, and what each of them can do." },
];

const SOON = [
  { title: "Ask for a quote", text: "Send a new quote request with your company and delivery port already filled in." },
];

const contactLink =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-navy hover:bg-slate-50";

/** The portal home page: who is signed in, for which company, and how to reach TerraTechBharat. */
export default async function PortalHomePage() {
  const { current } = await requirePortal();
  const settings = await getSiteSettings().catch(() => null);
  const uae = current.country === "AE";
  const phone = settings ? (uae ? settings.uaePhone : settings.indiaPhone) : "";
  const whatsapp = settings ? (uae ? settings.uaeWhatsapp : settings.indiaWhatsapp) || phone : "";
  const officeEmail = settings ? (uae ? settings.uaeEmail : settings.indiaEmail) : "";
  const email = mailtoHref(officeEmail) ? officeEmail : "info@terratechbharat.com";
  const call = telHref(phone);
  const chat = whatsappHref(whatsapp);
  const mail = mailtoHref(email);

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Welcome</h1>
      <p className="mt-2 text-slate-700 [overflow-wrap:anywhere]">
        You are signed in for <strong>{current.company}</strong> as {PORTAL_ROLE_LABELS[current.role]}: {PORTAL_ROLE_HINTS[current.role].toLowerCase()}
      </p>

      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {READY.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="block h-full rounded-lg border border-slate-200 bg-white p-4 hover:border-navy">
              <span className="font-semibold text-navy underline-offset-4">{item.title}</span>
              <span className="mt-1 block text-sm text-slate-600">{item.text}</span>
            </Link>
          </li>
        ))}
      </ul>

      <section aria-labelledby="soon-heading" className="mt-8">
        <h2 id="soon-heading" className="text-lg font-semibold text-navy">
          Coming to your portal
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {SOON.map((item) => (
            <li key={item.title} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="font-semibold text-slate-900">{item.title}</p>
              <p className="mt-1 text-sm text-slate-600">{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="contact-heading" className="mt-10">
        <h2 id="contact-heading" className="text-lg font-semibold text-navy">
          Talk to us
        </h2>
        <p className="mt-1 text-sm text-slate-600">For quotes, orders or anything else, reach the TerraTechBharat team.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {call ? (
            <a href={call} className={contactLink}>
              Call {phone}
            </a>
          ) : null}
          {chat ? (
            <a href={chat} target="_blank" rel="noopener noreferrer" className={contactLink}>
              WhatsApp
            </a>
          ) : null}
          {mail ? (
            <a href={mail} className={contactLink}>
              Email {email}
            </a>
          ) : null}
        </div>
      </section>
    </div>
  );
}
