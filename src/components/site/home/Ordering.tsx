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
    <section aria-labelledby="ordering-heading" className="sec bg-tint">
      <div className="container-page">
        <SectionHead
          id="ordering-heading"
          title="How ordering works."
          lead="Wholesale only. We quote for full rolls and project quantities, delivered to your site in India or the UAE."
        />
        <ol className="mt-10 grid sm:mt-12 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex flex-col gap-2.5 border-t-[1.5px] border-navy pb-6 pt-5 sm:pr-7 sm:pt-7">
              <span aria-hidden="true" className="text-[44px] font-extrabold leading-none tracking-[-0.03em] text-orange-dark tabular-nums">
                {index + 1}
              </span>
              <h3 className="t-h4">{step.title}</h3>
              <p className="text-[15.5px] leading-relaxed text-mute">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
