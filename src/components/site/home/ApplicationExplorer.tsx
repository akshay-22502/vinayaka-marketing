"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { Layer } from "@/lib/build-ups";
import type { Footage } from "@/lib/footage";
import { CoverImage } from "../CoverImage";
import { Film } from "../Film";
import { GroundCut, type LayerProduct } from "../GroundCut";

export type ExplorerItem = {
  slug: string;
  name: string;
  summary: string;
  /** An uploaded photo, when the application has one. It replaces the stock picture. */
  photo: string | null;
  footage: Footage | null;
  placeholder: string;
  layers: Layer[];
};

type Props = { items: ExplorerItem[]; products: Record<string, LayerProduct> };

/** Pick a job and see it twice: the site above ground, and the same ground cut open under it. */
export function ApplicationExplorer({ items, products }: Props) {
  const [open, setOpen] = useState(0);
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (open + step + items.length) % items.length;
    setOpen(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:gap-14">
      <div
        role="tablist"
        aria-label="Applications"
        onKeyDown={onKeyDown}
        className="-mx-4 flex gap-6 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-0"
      >
        {items.map((item, index) => (
          <button
            key={item.slug}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={index === open}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={index === open ? 0 : -1}
            onClick={() => setOpen(index)}
            className={`shrink-0 border-b-[3px] py-3 text-left text-lg font-bold tracking-[-0.02em] whitespace-nowrap transition-colors lg:border-b lg:border-rule lg:py-4 lg:text-[1.625rem] lg:leading-tight lg:whitespace-normal ${
              index === open ? "border-copper text-navy lg:border-copper" : "border-transparent text-mute hover:text-navy"
            }`}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div className="min-w-0">
        {items.map((item, index) => (
          <div
            key={item.slug}
            role="tabpanel"
            id={`${id}-panel-${index}`}
            aria-labelledby={`${id}-tab-${index}`}
            hidden={index !== open}
          >
            {/* Only the open panel mounts its picture and film, so six are never fetched at once. */}
            <div className="relative h-64 overflow-hidden bg-navy-deep sm:h-[26rem]">
              {index !== open ? null : item.photo ? (
                <CoverImage src={item.photo} alt="" sizes="(min-width: 1024px) 60vw, 100vw" />
              ) : item.footage ? (
                <Film footage={item.footage} sizes="(min-width: 1024px) 60vw, 100vw" />
              ) : (
                <CoverImage src={item.placeholder} alt="" sizes="(min-width: 1024px) 60vw, 100vw" />
              )}
            </div>
            <GroundCut layers={item.layers} products={products} size="panel" title={`${item.name}, from the top down`} />
            <div className="mt-6 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-10">
              <p className="max-w-[60ch] text-[1.0625rem] leading-relaxed text-mute">{item.summary}</p>
              <Link href={`/applications/${item.slug}`} className="link-site whitespace-nowrap">
                See {item.name.toLowerCase()}
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
