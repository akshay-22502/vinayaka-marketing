import { SectionHead } from "./SectionHead";

// A real sequence, so the steps are numbered.
const STEPS = [
  {
    title: "Send your requirement",
    text: "Drawings, a bill of quantities or a short note with quantities and the delivery location.",
  },
  { title: "Get a recommended grade", text: "We match the product and grade to your design and ground conditions." },
  { title: "Receive a quotation", text: "A quotation for your quantities and site, with datasheets for your consultant." },
  { title: "Dispatch", text: "Full rolls, with a packing list and shipping documents." },
];

/** How a wholesale order runs, in four steps. */
export function Ordering() {
  return (
    <section aria-labelledby="ordering-heading" className="sec">
      <div className="container-page">
        <SectionHead
          id="ordering-heading"
          title="How ordering works."
          lead="Wholesale only. We quote for full rolls and project quantities, delivered to your site in India or the UAE."
        />
        <ol className="mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step.title} className="grid grid-cols-[2.75rem_minmax(0,1fr)] content-start gap-x-3 gap-y-2 lg:grid-cols-1 lg:gap-y-4">
              <span
                aria-hidden="true"
                className="row-span-2 grid size-11 place-items-center rounded-full bg-navy text-lg font-extrabold text-white tabular-nums lg:row-span-1"
              >
                {index + 1}
              </span>
              <h3 className="t-h4 self-center lg:self-start">{step.title}</h3>
              <p className="col-start-2 leading-relaxed text-mute lg:col-start-1">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
