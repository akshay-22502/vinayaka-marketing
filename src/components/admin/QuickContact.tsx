/** Call and WhatsApp as two small buttons on a list row, so a call needs no detour. A company without a number has none. */
export function QuickContact({ name, call, whatsapp }: { name: string; call: string | null; whatsapp: string | null }) {
  if (!call && !whatsapp) return null;
  const button = "inline-flex size-10 items-center justify-center rounded-md text-navy hover:bg-navy hover:text-white";
  return (
    <div className="-my-1.5 flex flex-col justify-end sm:flex-row">
      {call ? (
        <a href={call} aria-label={`Phone ${name}`} title="Call" className={button}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            <path d="M5 4h4l1.7 4.6-2.2 1.6a12 12 0 0 0 5.3 5.3l1.6-2.2L20 15v4a1.5 1.5 0 0 1-1.6 1.5C10.5 20 4 13.5 3.5 5.6A1.5 1.5 0 0 1 5 4z" />
          </svg>
        </a>
      ) : null}
      {whatsapp ? (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Message ${name} on WhatsApp (opens in a new tab)`} title="WhatsApp" className={button}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 20.5l1.3-4.5a8.5 8.5 0 1 1 3.3 3.2z" />
            <path d="M8.5 11.5h7M8.5 14.5h4" />
          </svg>
        </a>
      ) : null}
    </div>
  );
}
