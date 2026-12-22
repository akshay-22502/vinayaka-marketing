import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { allFootage } from "@/lib/footage";

const inPublic = (path: string) => existsSync(join(process.cwd(), "public", path));

describe("site photos and films", () => {
  it.each(allFootage().map((item) => [item.image, item] as const))("%s is on disk and fully credited", (_, item) => {
    expect(inPublic(item.image)).toBe(true);
    if (item.video) expect(inPublic(item.video)).toBe(true);
    expect(item.alt.length).toBeGreaterThan(10);
    expect(item.author).not.toBe("");
    expect(item.author).not.toMatch(/contributor|unknown/i);
    expect(item.licence).not.toBe("");
    expect(item.source).toMatch(/^https:\/\//);
  });

  it("lists each picture once", () => {
    const images = allFootage().map((item) => item.image);
    expect(new Set(images).size).toBe(images.length);
  });
});
