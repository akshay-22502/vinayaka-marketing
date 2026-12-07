import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TRANSPARENT_GIF,
  addOpenPixel,
  clickUrl,
  emailStats,
  formatRate,
  isTrackingToken,
  openPixelUrl,
  safeRedirectTarget,
  trackClicks,
} from "@/lib/campaigns/open-tracking";

const SITE = "https://www.terratechbharat.com";
const TOKEN = "3f2b8c1e-6a4d-4e8f-9b1a-2c3d4e5f6a7b";

describe("open image", () => {
  it("builds the image address and puts the image just before </body>", () => {
    const url = openPixelUrl(`${SITE}/`, TOKEN);
    expect(url).toBe(`${SITE}/api/email/open/${TOKEN}`);
    const html = addOpenPixel("<html><body><p>Hi</p></BODY></html>", url);
    expect(html).toMatch(new RegExp(`<p>Hi</p><img src="${url}" width="1" height="1" alt=""[^>]*/></BODY></html>$`));
  });

  it("appends the image when the HTML has no body tag", () => {
    expect(addOpenPixel("<p>Hi</p>", "x")).toMatch(/^<p>Hi<\/p><img src="x"/);
  });

  it("serves a real 1x1 GIF", () => {
    expect(String.fromCharCode(...TRANSPARENT_GIF.slice(0, 6))).toBe("GIF89a");
  });
});

describe("trackClicks", () => {
  it("routes links to our site through the click counter, keeping the full address", () => {
    const html = `<a href="https://terratechbharat.com/quote?utm_source=email&amp;utm_campaign=x#form" style="c">Q</a>`;
    const target = "https://terratechbharat.com/quote?utm_source=email&utm_campaign=x#form";
    expect(trackClicks(html, SITE, TOKEN)).toBe(`<a href="${clickUrl(SITE, TOKEN, target)}" style="c">Q</a>`);
    expect(clickUrl(SITE, TOKEN, target)).toBe(`${SITE}/api/email/click/${TOKEN}?u=${encodeURIComponent(target)}`);
  });

  it("leaves unsubscribe, API, other-site, phone and mail links alone", () => {
    const html = [
      `<a href="${SITE}/unsubscribe?t=abc">U</a>`,
      `<a href="${SITE}/api/unsubscribe?t=abc">A</a>`,
      `<a href="https://wa.me/917623001986">W</a>`,
      `<a href="https://terratechbharat.com.evil.example/quote">E</a>`,
      `<a href="tel:+917623001986">T</a>`,
      `<a href="mailto:info@terratechbharat.com">M</a>`,
      `<img src="${SITE}/email/geogrid.png">`,
    ].join("");
    expect(trackClicks(html, SITE, TOKEN)).toBe(html);
  });

  it("tracks the bare home page link", () => {
    expect(trackClicks(`<a href="${SITE}">H</a>`, SITE, TOKEN)).toBe(`<a href="${clickUrl(SITE, TOKEN, SITE)}">H</a>`);
  });
});

describe("safeRedirectTarget", () => {
  it("allows pages of our own site, with or without www", () => {
    expect(safeRedirectTarget("https://terratechbharat.com/quote?a=1", SITE)).toBe("https://terratechbharat.com/quote?a=1");
    expect(safeRedirectTarget(`${SITE}/products/geogrid#specs`, SITE)).toBe(`${SITE}/products/geogrid#specs`);
  });

  it("sends anything else to the home page", () => {
    for (const raw of [
      null,
      "",
      "not a url",
      "https://evil.example/",
      "https://terratechbharat.com.evil.example/",
      "https://user:pass@terratechbharat.com/",
      "javascript:alert(1)",
      "//evil.example/",
    ]) {
      expect(safeRedirectTarget(raw, SITE)).toBe(`${SITE}/`);
    }
  });
});

describe("isTrackingToken", () => {
  it("accepts UUIDs only", () => {
    expect(isTrackingToken(TOKEN)).toBe(true);
    expect(isTrackingToken("abc")).toBe(false);
    expect(isTrackingToken(null)).toBe(false);
  });
});

describe("emailStats", () => {
  it("counts rates over tracked emails only, so emails sent before tracking are not unopened", () => {
    const stats = emailStats([
      { tracked: false, opened_at: null, clicked_at: null },
      { tracked: false, opened_at: null, clicked_at: null },
      { tracked: true, opened_at: "2026-12-04T10:00:00Z", clicked_at: "2026-12-04T10:01:00Z" },
      { tracked: true, opened_at: "2026-12-04T11:00:00Z", clicked_at: null },
      { tracked: true, opened_at: null, clicked_at: null },
      { tracked: true, opened_at: null, clicked_at: null },
    ]);
    expect(stats).toEqual({ sent: 6, tracked: 4, opened: 2, clicked: 1, openRate: 0.5, clickRate: 0.25 });
    expect(formatRate(stats.openRate)).toBe("50%");
  });

  it("has no rate before anything tracked went out", () => {
    const stats = emailStats([{ tracked: false, opened_at: null, clicked_at: null }]);
    expect(stats.openRate).toBeNull();
    expect(formatRate(stats.openRate)).toBe("–");
  });
});

describe("tracking routes", () => {
  const rpc = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    rpc.mockReset().mockResolvedValue({ data: true, error: null });
    vi.doMock("@/lib/supabase/public", () => ({ getPublicClient: () => ({ rpc }) }));
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  });

  afterEach(() => {
    vi.doUnmock("@/lib/supabase/public");
    vi.unstubAllEnvs();
  });

  it("the open image counts the open and returns an uncached GIF", async () => {
    const { GET } = await import("@/app/api/email/open/[token]/route");
    const response = await GET(new Request(`${SITE}/api/email/open/${TOKEN}`), { params: Promise.resolve({ token: TOKEN }) });
    expect(rpc).toHaveBeenCalledWith("record_email_open", { token: TOKEN });
    expect(response.headers.get("Content-Type")).toBe("image/gif");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it("the open image still returns a GIF for a bad token or a failed count, without calling the database for junk", async () => {
    rpc.mockRejectedValue(new Error("down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("@/app/api/email/open/[token]/route");
    const bad = await GET(new Request(`${SITE}/api/email/open/x`), { params: Promise.resolve({ token: "x" }) });
    expect(bad.status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    const failed = await GET(new Request(`${SITE}/api/email/open/${TOKEN}`), { params: Promise.resolve({ token: TOKEN }) });
    expect(failed.status).toBe(200);
    spy.mockRestore();
  });

  it("a tracked link counts the click and redirects only to our own site", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/email/click/[token]/route");
    const target = `${SITE}/quote?utm_source=email`;
    const ok = await GET(new NextRequest(clickUrl(SITE, TOKEN, target)), { params: Promise.resolve({ token: TOKEN }) });
    expect(rpc).toHaveBeenCalledWith("record_email_click", { token: TOKEN });
    expect(ok.status).toBe(302);
    expect(ok.headers.get("Location")).toBe(target);

    const evil = await GET(new NextRequest(clickUrl(SITE, TOKEN, "https://evil.example/")), { params: Promise.resolve({ token: TOKEN }) });
    expect(evil.headers.get("Location")).toBe(`${SITE}/`);
  });
});
