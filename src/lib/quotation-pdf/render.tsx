import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { QuotationDocument, type QuotationPdfData } from "./QuotationDocument";

/** The quotation as PDF bytes. */
export async function renderQuotationPdf(data: QuotationPdfData): Promise<Buffer> {
  return renderToBuffer(<QuotationDocument data={data} />);
}
