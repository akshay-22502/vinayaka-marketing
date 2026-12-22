// Typical build-ups, drawn as labelled cross-sections (components/site/GroundCut.tsx).
// Layers run top to bottom. A layer with `product` is one of ours: it is drawn in copper and links
// to that product, if it is published. The rest (soil, fill, surfacing) is supplied by others.

export type LayerKind =
  | "asphalt"
  | "aggregate"
  | "ballast"
  | "blocks"
  | "clay"
  | "fill"
  | "soil"
  | "topsoil"
  | "waste"
  | "water"
  | "geogrid"
  | "geotextile"
  | "geomembrane"
  | "geocell";

export type Layer = {
  kind: LayerKind;
  /** What the layer is, e.g. "Granular base". For our layers, the role it plays. */
  label: string;
  /** Slug of the product we supply for this layer. */
  product?: string;
};

/** The road build-up on the home page. */
export const HOME_BUILD_UP: Layer[] = [
  { kind: "asphalt", label: "Asphalt wearing course" },
  { kind: "aggregate", label: "Granular base" },
  { kind: "geogrid", label: "Base reinforcement", product: "pp-biaxial-geogrid" },
  { kind: "geotextile", label: "Separator", product: "woven-geotextile" },
  { kind: "soil", label: "Soft subgrade" },
];

/** Build-ups for the starter applications, by slug. An application without one shows its picture instead. */
export const APPLICATION_BUILD_UPS: Record<string, Layer[]> = {
  "roads-and-pavements": [
    { kind: "asphalt", label: "Asphalt wearing course" },
    { kind: "geogrid", label: "Asphalt reinforcement", product: "fiberglass-geogrid" },
    { kind: "aggregate", label: "Granular base" },
    { kind: "geogrid", label: "Base stabilisation", product: "pp-biaxial-geogrid" },
    { kind: "geotextile", label: "Separator", product: "woven-geotextile" },
    { kind: "soil", label: "Soft subgrade" },
  ],
  "slopes-and-retaining-walls": [
    { kind: "blocks", label: "Facing blocks" },
    { kind: "geogrid", label: "Soil reinforcement", product: "hdpe-uniaxial-geogrid" },
    { kind: "fill", label: "Compacted fill" },
    { kind: "geotextile", label: "Drainage filter", product: "nonwoven-geotextile" },
    { kind: "soil", label: "Retained soil" },
  ],
  "landfills-and-containment": [
    { kind: "waste", label: "Waste" },
    { kind: "geotextile", label: "Liner protection", product: "pp-filament-nonwoven-geotextile" },
    { kind: "geomembrane", label: "Primary liner", product: "hdpe-geomembrane" },
    { kind: "clay", label: "Compacted clay liner" },
    { kind: "soil", label: "Subgrade" },
  ],
  "ponds-and-canals": [
    { kind: "water", label: "Water" },
    { kind: "geomembrane", label: "Lining", product: "lldpe-geomembrane" },
    { kind: "geotextile", label: "Cushion layer", product: "nonwoven-geotextile" },
    { kind: "soil", label: "Trimmed subgrade" },
  ],
  "erosion-control": [
    { kind: "topsoil", label: "Vegetated topsoil" },
    { kind: "geocell", label: "Topsoil confinement", product: "hdpe-geocell" },
    { kind: "geotextile", label: "Filter", product: "nonwoven-geotextile" },
    { kind: "soil", label: "Slope soil" },
  ],
  railways: [
    { kind: "ballast", label: "Sleepers and ballast" },
    { kind: "geogrid", label: "Ballast stabilisation", product: "pp-biaxial-geogrid" },
    { kind: "aggregate", label: "Sub-ballast" },
    { kind: "geotextile", label: "Separator", product: "woven-geotextile" },
    { kind: "soil", label: "Formation" },
  ],
};

/** True for the layers we supply (the geosynthetics). */
export function isOurs(layer: Layer): boolean {
  return layer.product !== undefined;
}

/** Published products as layer links, by slug, from the product options list. */
export function layerProducts(
  options: { slug: string; name: string; category: { slug: string } }[],
): Record<string, { name: string; href: string }> {
  return Object.fromEntries(
    options.map((option) => [option.slug, { name: option.name, href: `/products/${option.category.slug}/${option.slug}` }]),
  );
}

/** The applications whose build-up uses one of these products, for "where it goes" on product and line pages. */
export function buildUpsWith(products: string[]): string[] {
  return Object.keys(APPLICATION_BUILD_UPS).filter((slug) =>
    APPLICATION_BUILD_UPS[slug].some((layer) => layer.product && products.includes(layer.product)),
  );
}
