import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { QuotationDocument, type QuotationPdfData } from "./QuotationDocument";

const TIMEOUT_MS = 20_000;

/**
 * The quotation as PDF bytes. Rejects instead of hanging: when pdfkit cannot load a font, the
 * error surfaces outside renderToBuffer's promise, which then never settles.
 */
export async function renderQuotationPdf(data: QuotationPdfData): Promise<Buffer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The quotation PDF took too long to render")), TIMEOUT_MS);
  });
  try {
    return await Promise.race([renderToBuffer(<QuotationDocument data={data} />), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
