import { quotationFileName } from "@/lib/admin/quotations";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { loadPortalQuote } from "@/lib/portal/quote-server";
import { requirePortal } from "@/lib/portal/session";
import { loadQuotationPdfData } from "@/lib/quotation-pdf/load";
import { renderQuotationPdf } from "@/lib/quotation-pdf/render";
import { getServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Context = { params: Promise<{ id: string }> };

/**
 * A quotation's PDF for the buyer: the same PDF the admin downloads. The quotation must be one of the
 * member's company's visible quotations (checked first); only then is the PDF made with the server's
 * client. The PDF never prints the private notes.
 */
export async function GET(request: Request, { params }: Context) {
  const { current } = await requirePortal();
  const { id } = await params;
  if (!UUID_PATTERN.test(id) || !(await loadPortalQuote(current.buyer_id, id))) return new Response("Not found", { status: 404 });

  const data = await loadQuotationPdfData(getServiceClient(), id);
  if (!data) return new Response("Not found", { status: 404 });
  let pdf: Buffer;
  try {
    pdf = await renderQuotationPdf(data);
  } catch (error) {
    console.error("Portal quotation PDF failed", error);
    return new Response("The PDF could not be made. Please try again in a minute.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const name = quotationFileName(data.quote);
  const asciiName = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
