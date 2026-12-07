import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SOURCE_STORAGE_KEY,
  addUtmTags,
  campaignTag,
  cleanSource,
  rememberSource,
  rememberedSource,
  sourceFromSearch,
} from "@/lib/campaigns/tracking";

const SITE = "https://www.terratechbharat.com";
const UTM = "utm_source=email&amp;utm_medium=email&amp;utm_campaign=1-intro";

describe("campaignTag", () => {
  it("turns a campaign name into a slug", () => {
    expect(campaignTag("1. Intro with products (day 1)")).toBe("1-intro-with-products-day-1");
    expect(campaignTag("!!!")).toBe("campaign");
  });
});

describe("addUtmTags", () => {
  it("tags links to our site, with or without www, keeping query and hash", () => {
    const html = `<a href="https://terratechbharat.com/quote">Q</a><a href="https://www.terratechbharat.com/products/geogrid?x=1#specs">G</a><a href="https://www.terratechbharat.com">H</a>`;
    expect(addUtmTags(html, SITE, "1-intro")).toBe(
      `<a href="https://terratechbharat.com/quote?${UTM}">Q</a><a href="https://www.terratechbharat.com/products/geogrid?x=1&amp;${UTM}#specs">G</a><a href="https://www.terratechbharat.com/?${UTM}">H</a>`,
    );
  });

  it("leaves unsubscribe, API, already-tagged, image and other-site links alone", () => {
    const html = [
      `<a href="${SITE}/unsubscribe?t=abc">u</a>`,
      `<a href="${SITE}/api/unsubscribe?t=abc">u</a>`,
      `<a href="${SITE}/quote?utm_source=x">q</a>`,
      `<img src="${SITE}/email/road.png">`,
      `<a href="https://wa.me/917623001986">w</a>`,
      `<a href="https://terratechbharat.com.evil.example/quote">e</a>`,
    ].join("");
    expect(addUtmTags(html, SITE, "1-intro")).toBe(html);
  });

  it("returns the html unchanged for a bad site URL", () => {
    expect(addUtmTags(`<a href="${SITE}/quote">q</a>`, "not a url", "x")).toBe(`<a href="${SITE}/quote">q</a>`);
  });
});

describe("sources", () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads the source from UTM tags", () => {
    expect(sourceFromSearch("?utm_source=email&utm_medium=email&utm_campaign=1-intro")).toBe("email / 1-intro");
    expect(sourceFromSearch("?x=1")).toBeNull();
  });

  it("cleans odd characters and long values", () => {
    expect(cleanSource("<script>Email</script>")).toBe("scriptemail/script");
    expect(cleanSource("a".repeat(500))).toHaveLength(120);
  });

  it("remembers the source for 30 days", () => {
    rememberSource("?utm_medium=email&utm_campaign=2-grade-guide", 1_000);
    expect(rememberedSource(2_000)).toBe("email / 2-grade-guide");
    expect(rememberedSource(1_000 + 31 * 24 * 60 * 60 * 1000)).toBe("");
  });

  it("keeps the earlier source when the new page has no tags, and ignores junk in storage", () => {
    rememberSource("?utm_medium=email&utm_campaign=a", 1_000);
    rememberSource("", 2_000);
    expect(rememberedSource(3_000)).toBe("email / a");
    window.localStorage.setItem(SOURCE_STORAGE_KEY, "{bad");
    expect(rememberedSource(3_000)).toBe("");
  });
});
