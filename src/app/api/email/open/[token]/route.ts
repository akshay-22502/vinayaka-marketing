import { TRANSPARENT_GIF } from "@/lib/campaigns/open-tracking";
import { recordEmailEvent } from "@/lib/campaigns/record-event";

// The invisible image in each campaign email. Loading it counts the email as opened, then returns
// a 1x1 transparent GIF. Never cached, so each load reaches us.

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await recordEmailEvent("open", token);
  return new Response(TRANSPARENT_GIF, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(TRANSPARENT_GIF.byteLength),
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "X-Robots-Tag": "noindex",
    },
  });
}
