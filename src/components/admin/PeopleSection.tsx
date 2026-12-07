import Link from "next/link";
import { linkedinHref, newPersonHref, personName, personWhatsapp, type CompanyRef } from "@/lib/admin/people";
import { safeMailto } from "@/lib/admin/quote-view";
import { telHref, whatsappHref } from "@/lib/contact";

export type PersonCard = {
  id: string;
  title: string;
  name: string;
  position: string;
  department: string;
  phone: string;
  mobile: string;
  whatsapp: string;
  email: string;
  linkedin: string;
  address: string;
  notes: string;
  is_primary: boolean;
};

/** The columns a PersonCard needs. */
export const PERSON_CARD_COLUMNS = "id, title, name, position, department, phone, mobile, whatsapp, email, linkedin, address, notes, is_primary";

const contactLink =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-navy hover:bg-slate-50";

/** The quick contact buttons for one person: Call, WhatsApp, Email, LinkedIn. */
export function PersonLinks({ person }: { person: Omit<PersonCard, "id" | "title" | "name" | "position" | "department" | "address" | "notes" | "is_primary"> }) {
  const call = telHref(person.mobile) ?? telHref(person.phone);
  const whatsapp = whatsappHref(personWhatsapp(person));
  const mailto = safeMailto(person.email);
  const linkedin = linkedinHref(person.linkedin);
  if (!call && !whatsapp && !mailto && !linkedin) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {call ? (
        <a href={call} className={contactLink}>
          Call
        </a>
      ) : null}
      {whatsapp ? (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={contactLink}>
          WhatsApp
        </a>
      ) : null}
      {mailto ? (
        <a href={mailto} className={contactLink}>
          Email
        </a>
      ) : null}
      {linkedin ? (
        <a href={linkedin} target="_blank" rel="noopener noreferrer" className={contactLink}>
          LinkedIn
        </a>
      ) : null}
    </div>
  );
}

/**
 * The "People" section of a buyer or supplier page: each person with their position, numbers and
 * quick contact buttons, and "Add a person". Everything is plain text (escaped by React); links are
 * only made from values that passed a strict check.
 */
export function PeopleSection({ company, people }: { company: CompanyRef; people: PersonCard[] }) {
  return (
    <section aria-labelledby="people-heading" className="mt-10 max-w-2xl scroll-mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="people-heading" className="text-lg font-semibold text-navy">
          People
        </h2>
        <Link href={newPersonHref(company)} className="btn btn-secondary">
          Add a person
        </Link>
      </div>
      {people.length === 0 ? (
        <p className="mt-3 text-slate-600">No people yet. Add the people you deal with here, with their position, phone and email.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
          {people.map((person) => {
            const details = [
              person.phone ? `Phone ${person.phone}` : "",
              person.mobile ? `Mobile ${person.mobile}` : "",
              person.whatsapp && person.whatsapp !== person.mobile ? `WhatsApp ${person.whatsapp}` : "",
              person.email ? person.email : "",
            ].filter(Boolean);
            return (
              <li key={person.id} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
                      {personName(person)}
                      {person.is_primary ? (
                        <span className="ml-2 inline-block rounded-full bg-navy/10 px-2 py-0.5 align-middle text-xs font-semibold text-navy">Main contact</span>
                      ) : null}
                    </p>
                    {person.position || person.department ? (
                      <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">{[person.position, person.department].filter(Boolean).join(", ")}</p>
                    ) : null}
                  </div>
                  <Link
                    href={`/admin/people/${person.id}`}
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4"
                    aria-label={`Edit ${personName(person)}`}
                  >
                    Edit
                  </Link>
                </div>
                {details.length > 0 ? <p className="mt-1 text-sm text-slate-700 [overflow-wrap:anywhere]">{details.join(" · ")}</p> : null}
                {person.address ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 [overflow-wrap:anywhere]">{person.address}</p> : null}
                {person.notes ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 [overflow-wrap:anywhere]">{person.notes}</p> : null}
                <PersonLinks person={person} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
