import type { CSSProperties } from "react";
import type { Layer, LayerKind } from "@/lib/build-ups";
import { isOurs } from "@/lib/build-ups";

/** A product a layer can link to. Missing products (unpublished) leave the layer unlinked. */
export type LayerProduct = { name: string; href: string };

type Props = {
  layers: Layer[];
  /** Published products by slug, for the labels of our layers. */
  products: Record<string, LayerProduct>;
  /** Says what the drawing shows, for screen readers. */
  title: string;
  /** Unique on the page: prefixes the SVG pattern ids. */
  id: string;
  /** Leader lines and labels beside the drawing. Off for the small drawings in listings. */
  labels?: boolean;
  /** A second line under a product's label, e.g. a grade, by product slug. */
  notes?: Record<string, string>;
  /** Makes the soil and fill bands thicker; the geosynthetic lines grow less. */
  scale?: number;
  /** Builds the section up layer by layer on load, then brings in the labels (not with reduced motion). */
  animate?: boolean;
};

/** Stagger for the load animation (globals.css, .xs-band and .xs-label). */
const order = (i: number) => ({ "--i": i }) as CSSProperties;

// Band thickness in drawing units (the drawing is 600 wide), before `scale`.
const THICKNESS: Record<LayerKind, number> = {
  asphalt: 30,
  water: 46,
  waste: 56,
  clay: 40,
  topsoil: 30,
  blocks: 44,
  ballast: 56,
  aggregate: 70,
  soil: 84,
  geogrid: 6,
  geotextile: 6,
  geomembrane: 7,
  geocell: 34,
};
const THIN: LayerKind[] = ["geogrid", "geotextile", "geomembrane"];

// Two label layouts: beside the drawing on wide screens, and larger type with a narrower drawing on
// phones, so the labels stay readable when the whole SVG is scaled down to the screen.
const WIDE = { width: 1000, draw: 600, font: 19, sub: 15, gap: 50, plainGap: 34 };
const NARROW = { width: 700, draw: 250, font: 26, sub: 21, gap: 66, plainGap: 44 };

const NAVY = "#253f70";
const ORANGE = "#d97a3a";
const ORANGE_TEXT = "#a8531a";
const MUTE = "#667085";

function Band({ layer, y, h, w, id }: { layer: Layer; y: number; h: number; w: number; id: string }) {
  const repeat = (step: number, from = 0) => Array.from({ length: Math.ceil((w - from) / step) }, (_, k) => from + k * step);
  switch (layer.kind) {
    case "asphalt":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill="#3a4250" />
          {repeat(100, 30).map((x) => (
            <rect key={x} x={x} y={y + h / 2 - 2} width={50} height={4} fill="#ffffff" />
          ))}
        </g>
      );
    case "aggregate":
      return <rect x={0} y={y} width={w} height={h} fill={`url(#${id}-agg)`} />;
    case "soil":
      return <rect x={0} y={y} width={w} height={h} fill={`url(#${id}-soil)`} />;
    case "clay":
      return <rect x={0} y={y} width={w} height={h} fill="#c9a77f" />;
    case "water":
      return <rect x={0} y={y} width={w} height={h} fill={`url(#${id}-water)`} />;
    case "waste":
      return <rect x={0} y={y} width={w} height={h} fill={`url(#${id}-waste)`} />;
    case "topsoil":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill="#b9d3a2" />
          {repeat(20, 10).map((x) => (
            <path key={x} d={`M${x} ${y} l-4 -9 M${x} ${y} l4 -11`} stroke="#6f9a52" strokeWidth={2} />
          ))}
        </g>
      );
    case "ballast":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill={`url(#${id}-ballast)`} />
          <rect x={0} y={y - 14} width={w} height={5} fill="#5b6472" />
          {repeat(85, 18).map((x) => (
            <rect key={x} x={x} y={y - 10} width={56} height={16} fill="#6b5a48" />
          ))}
        </g>
      );
    case "blocks":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill="#e3e6ea" />
          {repeat(50, 4).map((x) => (
            <rect key={x} x={x} y={y + 4} width={46} height={h - 8} fill="#c4c9d1" stroke="#9aa2ae" />
          ))}
        </g>
      );
    case "geogrid":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill={ORANGE} />
          {repeat(15, 6).map((x) => (
            <rect key={x} x={x} y={y + h / 2 - 1.5} width={6} height={3} fill="#ffffff" />
          ))}
        </g>
      );
    case "geotextile":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill="#f6d8c2" />
          <path d={`M0 ${y + h / 2} H${w}`} stroke={ORANGE} strokeWidth={3.5} strokeDasharray="14 7" />
        </g>
      );
    case "geomembrane":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill="#1f242d" />
          <path d={`M0 ${y + 0.8} H${w}`} stroke={ORANGE} strokeWidth={1.6} />
        </g>
      );
    case "geocell":
      return (
        <g>
          <rect x={0} y={y} width={w} height={h} fill="#e7d9c5" />
          {repeat(30).map((x) => (
            <path key={x} d={`M${x} ${y} V${y + h}`} stroke={ORANGE} strokeWidth={3} />
          ))}
          <path d={`M0 ${y} H${w} M0 ${y + h} H${w}`} stroke={ORANGE} strokeWidth={1.5} />
        </g>
      );
  }
}

function Patterns({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={`${id}-agg`} width="14" height="14" patternUnits="userSpaceOnUse">
        <rect width="14" height="14" fill="#e9ecf0" />
        <circle cx="4" cy="4" r="2.2" fill="#a9b1bd" />
        <circle cx="11" cy="10" r="1.6" fill="#c3c9d2" />
      </pattern>
      <pattern id={`${id}-soil`} width="16" height="16" patternUnits="userSpaceOnUse">
        <rect width="16" height="16" fill="#e8d8c4" />
        <path d="M0 16 L16 0" stroke="#cdb08f" strokeWidth="1.2" />
      </pattern>
      <pattern id={`${id}-ballast`} width="22" height="22" patternUnits="userSpaceOnUse">
        <rect width="22" height="22" fill="#d4d8de" />
        <circle cx="6" cy="6" r="5" fill="#9aa2ae" />
        <circle cx="17" cy="15" r="5.5" fill="#b3bac4" />
      </pattern>
      <pattern id={`${id}-water`} width="40" height="12" patternUnits="userSpaceOnUse">
        <rect width="40" height="12" fill="#cfe2f3" />
        <path d="M0 6 Q10 2 20 6 T40 6" stroke="#a9c8e6" fill="none" strokeWidth="1.4" />
      </pattern>
      <pattern id={`${id}-waste`} width="18" height="18" patternUnits="userSpaceOnUse">
        <rect width="18" height="18" fill="#9a9d95" />
        <rect x="2" y="3" width="6" height="4" fill="#7d8178" />
        <rect x="11" y="10" width="5" height="5" fill="#b1b4ab" />
      </pattern>
    </defs>
  );
}

/** Lays the bands out top to bottom and returns each band's position. */
function stack(layers: Layer[], scale: number, top: number) {
  let y = top;
  return layers.map((layer) => {
    const grow = THIN.includes(layer.kind) ? Math.min(scale, 1.6) : scale;
    const h = Math.round(THICKNESS[layer.kind] * grow);
    const band = { layer, y, h };
    y += h + (isOurs(layer) ? 2 : 0);
    return band;
  });
}

function Labelled({ layers, products, title, id, notes = {}, scale = 1, animate = false, size }: Props & { size: typeof WIDE }) {
  const bands = stack(layers, scale, 20);
  const drawn = bands.at(-1)!;
  // Each label sits level with its band, pushed down when it would collide with the one above.
  const ys: number[] = [];
  bands.forEach((band, i) => {
    const prev = i > 0 ? bands[i - 1].layer : null;
    const gap = prev && (isOurs(prev) || isOurs(band.layer)) ? size.gap : size.plainGap;
    ys.push(Math.max(band.y + band.h / 2, i > 0 ? ys[i - 1] + gap : 0));
  });
  const height = Math.max(drawn.y + drawn.h + 20, ys.at(-1)! + size.sub + 24);
  const x0 = size.draw;
  const tx = x0 + 70;

  return (
    // A group, not an image: it holds product links, and VoiceOver hides an image's children.
    <svg viewBox={`0 0 ${size.width} ${height}`} role="group" aria-labelledby={`${id}-title`} className="block h-auto w-full font-[inherit]">
      <title id={`${id}-title`}>{title}</title>
      <Patterns id={id} />
      {/* Fill settles into place; our geosynthetics unroll across it from the left, like a roll being laid. */}
      {bands.map((band, i) => (
        <g
          key={i}
          className={animate ? (isOurs(band.layer) ? "xs-roll" : "xs-band") : undefined}
          style={animate ? order(i) : undefined}
        >
          <Band layer={band.layer} y={band.y} h={band.h} w={x0} id={id} />
        </g>
      ))}
      {bands.map((band, i) => {
        const ours = isOurs(band.layer);
        const product = band.layer.product ? products[band.layer.product] : undefined;
        const ay = band.y + band.h / 2;
        const ly = ys[i];
        const line = ours ? ORANGE : NAVY;
        const note = band.layer.product ? notes[band.layer.product] : undefined;
        const name = product?.name ?? band.layer.label;
        const label = ours ? (
          <>
            <text x={tx} y={ly - 2} fontSize={size.font} fontWeight={700} fill={ORANGE_TEXT} className={product ? "group-hover:underline" : undefined}>
              {name}
            </text>
            {note || product ? (
              <text x={tx} y={ly + size.sub + 4} fontSize={size.sub} fill={MUTE}>
                {note ?? band.layer.label}
              </text>
            ) : null}
          </>
        ) : (
          <text x={tx} y={ly + size.font / 3} fontSize={size.font - 1} fontWeight={500} fill={NAVY}>
            {band.layer.label}
          </text>
        );
        return (
          <g key={i} className={animate ? "xs-label" : undefined} style={animate ? order(i) : undefined}>
            {/* pathLength=1 lets the leader draw itself from the band out to its label (globals.css). */}
            <path
              d={`M${x0 - 24} ${ay} H${x0 + 20} L${x0 + 50} ${ly} H${x0 + 62}`}
              pathLength={1}
              className={animate ? "xs-leader" : undefined}
              stroke={line}
              strokeWidth={ours ? 2 : 1.2}
              fill="none"
            />
            <circle cx={x0 - 24} cy={ay} r={4} fill={ours ? ORANGE : "#ffffff"} stroke={line} strokeWidth={1.5} />
            {product ? (
              <a href={product.href} className="group">
                {/* Pointing at a product name outlines its layer in the drawing. */}
                <rect
                  x={1}
                  y={band.y - 4}
                  width={x0 - 2}
                  height={band.h + 8}
                  fill="none"
                  stroke={ORANGE}
                  strokeWidth={2}
                  className="xs-hl"
                />
                {label}
              </a>
            ) : (
              label
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * A typical build-up drawn as a cross-section. Only our layers (the geosynthetics) are orange.
 * With labels, every layer gets a leader line and a name, and our layers link to their product.
 * Without labels it is a small picture for listings.
 */
export function CrossSection(props: Props) {
  const { layers, title, id, labels = true, scale = 1 } = props;
  if (layers.length === 0) return null;

  if (!labels) {
    const bands = stack(layers, scale, 0);
    const last = bands.at(-1)!;
    return (
      <svg viewBox={`0 0 600 ${last.y + last.h}`} role="img" aria-label={title} className="block h-auto w-full">
        <Patterns id={id} />
        {bands.map((band, i) => (
          <Band key={i} layer={band.layer} y={band.y} h={band.h} w={600} id={id} />
        ))}
      </svg>
    );
  }

  return (
    <>
      <div className="hidden sm:block">
        <Labelled {...props} id={`${id}-w`} size={WIDE} />
      </div>
      <div className="sm:hidden">
        <Labelled {...props} id={`${id}-n`} size={NARROW} />
      </div>
    </>
  );
}
