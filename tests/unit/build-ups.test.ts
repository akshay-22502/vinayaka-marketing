import { describe, expect, it } from "vitest";
import { APPLICATION_BUILD_UPS, HOME_BUILD_UP, isOurs, layerProducts } from "@/lib/build-ups";
import { isCurrent } from "@/components/site/MainNav";

const ALL = [HOME_BUILD_UP, ...Object.values(APPLICATION_BUILD_UPS)];
const GEOSYNTHETIC = ["geogrid", "geotextile", "geomembrane", "geocell"];

describe("build-ups", () => {
  it("marks exactly the geosynthetic layers as ours", () => {
    for (const layers of ALL) {
      for (const layer of layers) {
        expect(isOurs(layer)).toBe(GEOSYNTHETIC.includes(layer.kind));
      }
    }
  });

  it("links each product to its page under its category", () => {
    expect(
      layerProducts([{ slug: "woven-geotextile", name: "Woven Geotextile", category: { slug: "geotextiles" } }]),
    ).toEqual({ "woven-geotextile": { name: "Woven Geotextile", href: "/products/geotextiles/woven-geotextile" } });
  });
});

describe("isCurrent", () => {
  it("matches the page and the pages under it, not lookalike paths", () => {
    expect(isCurrent("/products", "/products")).toBe(true);
    expect(isCurrent("/products/geogrids/pp-biaxial-geogrid", "/products")).toBe(true);
    expect(isCurrent("/products-old", "/products")).toBe(false);
    expect(isCurrent("/", "/about")).toBe(false);
  });
});
