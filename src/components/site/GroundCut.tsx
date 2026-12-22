import Link from "next/link";
import type { CSSProperties } from "react";
import { isOurs, type Layer, type LayerKind } from "@/lib/build-ups";

/** A product a layer can link to. Missing products (unpublished) leave the layer unlinked. */
export type LayerProduct = { name: string; href: string };

type Props = {
  layers: Layer[];
  /** Published products by slug, for the labels of our layers. */
  products: Record<string, LayerProduct>;
  /** Says what the cut shows, for screen readers. */
  title: string;
  /** "page" runs edge to edge with its labels on the page grid; "panel" fits a column. */
  size?: "page" | "panel";
  /** Lays our layers across from the left once, when the cut first appears. */
  animate?: boolean;
  /** Shallower top layers, for the cut that shares the first screen with the home film. */
  opening?: boolean;
};

// Height of each fill, in px at full size. globals.css scales them down on phones and in panels.
const DEPTH: Partial<Record<LayerKind, number>> = {
  asphalt: 78,
  water: 120,
  waste: 130,
  clay: 104,
  topsoil: 92,
  blocks: 120,
  ballast: 132,
  aggregate: 132,
  fill: 132,
  soil: 190,
};

type Row = { ours: false; layer: Layer } | { ours: true; layers: Layer[] };

/** Neighbouring layers of ours share one row, so two thin sheets that touch are drawn touching. */
export function cutRows(layers: Layer[]): Row[] {
  const rows: Row[] = [];
  for (const layer of layers) {
    const last = rows.at(-1);
    if (!isOurs(layer)) rows.push({ ours: false, layer });
    else if (last?.ours) last.layers.push(layer);
    else rows.push({ ours: true, layers: [layer] });
  }
  return rows;
}

/**
 * The ground cut open: each layer drawn in its own material, top to bottom. Our layers are the
 * copper ones, thicker than in life so they can be seen, labelled on the left and linked to their
 * product. What others supply is labelled on the right.
 */
export function GroundCut({ layers, products, title, size = "page", animate = false, opening = false }: Props) {
  if (layers.length === 0) return null;
  const inner = size === "page" ? "container-page" : "px-4 sm:px-5";
  return (
    <ol aria-label={title} data-cut={size} data-reveal-cut={animate ? "" : undefined} className={opening ? "cut cut-opening" : "cut"}>
      {cutRows(layers).map((row, index) =>
        row.ours ? (
          <li key={index} className="cut-ours" style={{ "--i": index } as CSSProperties}>
            <div aria-hidden="true" className="cut-strips">
              {row.layers.map((layer) => (
                <span key={layer.label} className={`cut-strip cut-strip-${layer.kind}`} />
              ))}
            </div>
            <div className={`${inner} relative flex flex-wrap items-center gap-2`}>
              {row.layers.map((layer) => {
                const product = layer.product ? products[layer.product] : undefined;
                const text = (
                  <>
                    <span className="font-bold">{product?.name ?? layer.label}</span>
                    {product ? <span className="cut-role">{layer.label}</span> : null}
                  </>
                );
                return product ? (
                  <Link key={layer.label} href={product.href} className="cut-tag cut-tag-ours">
                    {text}
                  </Link>
                ) : (
                  <span key={layer.label} className="cut-tag cut-tag-ours">
                    {text}
                  </span>
                );
              })}
            </div>
          </li>
        ) : (
          <li
            key={index}
            className={`cut-fill cut-fill-${row.layer.kind}`}
            style={{ "--depth": DEPTH[row.layer.kind] ?? 120 } as CSSProperties}
          >
            <div className={`${inner} flex justify-end`}>
              <span className="cut-tag">{row.layer.label}</span>
            </div>
          </li>
        ),
      )}
    </ol>
  );
}

/** The same cut without labels, for the foot of a listing picture. */
export function GroundStrip({ layers }: { layers: Layer[] }) {
  return (
    <div aria-hidden="true" className="cut cut-mini">
      {cutRows(layers).map((row, index) =>
        row.ours ? (
          <div key={index} className="cut-ours">
            <div className="cut-strips">
              {row.layers.map((layer) => (
                <span key={layer.label} className={`cut-strip cut-strip-${layer.kind}`} />
              ))}
            </div>
          </div>
        ) : (
          <div
            key={index}
            className={`cut-fill cut-fill-${row.layer.kind}`}
            style={{ "--depth": DEPTH[row.layer.kind] ?? 120 } as CSSProperties}
          />
        ),
      )}
    </div>
  );
}
