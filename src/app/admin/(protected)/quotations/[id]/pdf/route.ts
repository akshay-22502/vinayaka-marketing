import { quotationFileName } from "@/lib/admin/quotations";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { loadQuotationPdfData } from "@/lib/quotation-pdf/load";
import { renderQuotationPdf } from "@/lib/quotation-pdf/render";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Context = { params: Promise<{ id: string }> };

/** A quotation as a PDF (admins only). `?download=1` saves it as a file; otherwise it opens in the browser. */
export async function GET(request: Request, { params }: Context) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return new Response("Not found", { status: 404 });

  const data = await loadQuotationPdfData(supabase, id);
  if (!data) return new Response("Not found", { status: 404 });
  const pdf = await renderQuotationPdf(data);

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
