// Real site photos and films shown with each application and product line. They show how the
// materials are used in general; they are not TerraTechBharat projects, and the pages never say so.
// Every entry carries its author and licence, which the site prints on the picture and on /credits.

export type Footage = {
  /** Path in /public, a still. For a film this is its first frame. */
  image: string;
  /** A short silent loop in /public, when there is one. */
  video?: string;
  alt: string;
  /** Where to keep the crop, as a CSS object-position. */
  focus?: string;
  author: string;
  licence: string;
  licenceUrl?: string;
  source: string;
};

const PEXELS = { licence: "Pexels", licenceUrl: "https://www.pexels.com/license/" };
const CC_BY_3 = { licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/" };

const HIGHWAY: Footage = {
  image: "/footage/highway-earthworks.webp",
  video: "/footage/highway-earthworks.mp4",
  alt: "A highway under construction from the air: red earth, a pale stone base and the first strip of asphalt",
  author: "Toàn BDS",
  source: "https://www.pexels.com/video/aerial-view-of-highway-construction-site-30815309/",
  ...PEXELS,
};
const ASPHALT: Footage = {
  image: "/footage/laying-asphalt.webp",
  video: "/footage/laying-asphalt.mp4",
  alt: "Road workers raking fresh asphalt level",
  focus: "50% 60%",
  author: "Rohan Batra",
  source: "https://www.pexels.com/video/road-construction-workers-laying-asphalt-40615931/",
  ...PEXELS,
};
const SLOPE: Footage = {
  image: "/footage/slope-cover-soil.webp",
  alt: "A machine spreading soil down a long steep slope over sheets of geosynthetic",
  author: "Werner W. Müller and Fokke Saathoff",
  source: "https://commons.wikimedia.org/wiki/File:Geogrid_on_a_slope.jpg",
  ...CC_BY_3,
};
const LINER: Footage = {
  image: "/footage/landfill-liner.webp",
  alt: "Black geomembrane panels welded side by side across the base of a landfill, with white geotextile beside them",
  focus: "50% 70%",
  author: "Werner W. Müller and Fokke Saathoff",
  source: "https://commons.wikimedia.org/wiki/File:Geomembrane_installation.jpg",
  ...CC_BY_3,
};
const CANALS: Footage = {
  image: "/footage/irrigation-canals.webp",
  alt: "Irrigation canals branching from a main channel across farmland, from the air",
  author: "Kashif Shah",
  source: "https://www.pexels.com/photo/aerial-view-of-irrigation-canals-in-punjab-pakistan-31454645/",
  ...PEXELS,
};
const GRID_LAID: Footage = {
  image: "/footage/geogrid-laid.webp",
  alt: "Black geogrid rolled out over a white drainage mat, with soil being spread across it",
  author: "Dietrich Krieger",
  source: "https://commons.wikimedia.org/wiki/File:Geogitter-1.jpg",
  licence: "CC BY-SA 3.0",
  licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
};
const RAIL: Footage = {
  image: "/footage/rail-ballast.webp",
  alt: "A rail joint and timber sleepers bedded in stone ballast",
  author: "Brett Sayles",
  source: "https://www.pexels.com/photo/railway-981282/",
  ...PEXELS,
};
const RIVER: Footage = {
  image: "/footage/river-banks.webp",
  alt: "A river cutting through sandbanks beside a rock-armoured bank, from the air",
  author: "Brett Sayles",
  source: "https://www.pexels.com/photo/sandbanks-on-river-12984406/",
  ...PEXELS,
};

/** The film that opens the home page. */
export const HOME_FOOTAGE: Footage | null = HIGHWAY;

/** By application slug. An uploaded photo (Admin > Applications) replaces it. */
export const APPLICATION_FOOTAGE: Record<string, Footage> = {
  "roads-and-pavements": ASPHALT,
  "slopes-and-retaining-walls": SLOPE,
  "landfills-and-containment": LINER,
  "ponds-and-canals": CANALS,
  "erosion-control": RIVER,
  railways: RAIL,
};

/** By product line slug. An uploaded photo (Admin > Categories) replaces it. */
export const CATEGORY_FOOTAGE: Record<string, Footage> = {
  geogrid: GRID_LAID,
  geomembrane: LINER,
};

/** Every picture used, once each, for the credits page. */
export function allFootage(): Footage[] {
  const items = [HOME_FOOTAGE, ...Object.values(APPLICATION_FOOTAGE), ...Object.values(CATEGORY_FOOTAGE)];
  const seen = new Map<string, Footage>();
  for (const item of items) if (item) seen.set(item.image, item);
  return [...seen.values()];
}
