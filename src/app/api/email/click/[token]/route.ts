import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectTarget } from "@/lib/campaigns/open-tracking";
import { recordEmailEvent } from "@/lib/campaigns/record-event";
import { env } from "@/lib/env";

// A link in a campaign email: counts the click (and the open), then sends the reader on to the page.
// Only pages of our own site are allowed as targets, so this can never redirect somewhere else.

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = safeRedirectTarget(request.nextUrl.searchParams.get("u"), env.NEXT_PUBLIC_SITE_URL);
  await recordEmailEvent("click", token);
  return NextResponse.redirect(target, { status: 302, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
