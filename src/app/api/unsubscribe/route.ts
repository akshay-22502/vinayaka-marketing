import { NextResponse, type NextRequest } from "next/server";
import { unsubscribe } from "@/lib/campaigns/unsubscribe";

// One-click unsubscribe (RFC 8058): mail apps such as Gmail post here, with the token in the
// address, when a buyer presses their own "Unsubscribe" button. The /unsubscribe page posts here
// too. Only POST changes anything: link scanners that open the GET address must not unsubscribe.

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const outcome = await unsubscribe(request.nextUrl.searchParams.get("t"));
  const status = outcome === "done" ? 200 : outcome === "unknown" ? 404 : 500;
  return NextResponse.json({ outcome }, { status, headers: { "Cache-Control": "no-store" } });
}
