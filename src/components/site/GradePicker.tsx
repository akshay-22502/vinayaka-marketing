"use client";

import Link from "next/link";
import { createContext, useContext, useId, useState } from "react";
import type { SpecGrid } from "@/lib/content/types";
import { quoteHref } from "@/lib/quote/link";
import { SpecTable } from "./SpecTable";

type Product = { slug: string; name: string; grid: SpecGrid };
type Chosen = Product & { grade: number; choose: (grade: number) => void };

const GradeContext = createContext<Chosen | null>(null);

function useGrade(): Chosen {
  const value = useContext(GradeContext);
  if (!value) throw new Error("Grade parts must sit inside a GradeProvider.");
  return value;
}

/** Shares the chosen grade between the picker, the roll label and the specification table. */
export function GradeProvider({ children, ...product }: Product & { children: React.ReactNode }) {
  const [grade, choose] = useState(0);
  return <GradeContext.Provider value={{ ...product, grade, choose }}>{children}</GradeContext.Provider>;
}

/** One button per grade, like picking a size. */
export function GradeButtons() {
  const { grid, grade, choose } = useGrade();
  const name = useId();
  if (grid.models.length < 2) return null;
  return (
    <fieldset>
      <legend className="text-[15px] font-semibold text-navy">Choose a grade</legend>
      <div className="mt-3 flex flex-wrap gap-2">
        {grid.models.map((model, index) => (
          <label key={model} className="grade-option">
            <input type="radio" name={name} checked={index === grade} onChange={() => choose(index)} className="sr-only" />
            {model}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The chosen grade as the label on a roll: its code set large, then its first few values. */
export function RollLabel({ rows = 5 }: { rows?: number }) {
  const { name, grid, grade } = useGrade();
  const code = grid.models[grade];
  if (!code) return null;
  const values = grid.rows.flatMap((row) => {
    const value = row.values[grade];
    return value ? [{ name: row.name, value, unit: row.unit }] : [];
  });
  return (
    <div className="roll-label" aria-live="polite">
      <div className="flex items-baseline justify-between gap-4 bg-navy px-5 py-3 text-white">
        <p className="font-bold">{name}</p>
        <p className="shrink-0 text-sm text-on-navy">Grade</p>
      </div>
      <div className="px-5 pb-5 pt-4">
        <p className={`font-extrabold leading-none tracking-[-0.045em] text-navy tabular-nums ${code.length > 8 ? "text-4xl sm:text-5xl" : "text-6xl sm:text-7xl"}`}>
          {code}
        </p>
        <dl className="mt-5">
          {values.slice(0, rows).map((row) => (
            <div key={row.name} className="flex items-baseline justify-between gap-6 border-t border-rule py-2.5 text-[15px]">
              <dt className="text-mute">{row.name}</dt>
              <dd className="shrink-0 font-bold text-navy tabular-nums">
                {row.value}
                {row.unit ? <span className="font-medium text-mute"> {row.unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** The quote button for the chosen grade; the form opens with product and grade filled in. */
export function GradeQuoteLink() {
  const { slug, grid, grade } = useGrade();
  const code = grid.models[grade];
  return (
    <Link href={quoteHref(slug, code)} className="btn-site btn-site-primary">
      {code ? `Request a quote for ${code}` : "Request a quote"}
    </Link>
  );
}

/** The full specification table with the chosen grade's column marked. */
export function GradeTable() {
  const { name, grid, grade } = useGrade();
  return <SpecTable grid={grid} caption={`${name} specifications`} selected={grade} />;
}
