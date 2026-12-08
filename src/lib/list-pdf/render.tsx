import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { ListDocument, type ListPdfData } from "./ListDocument";

const TIMEOUT_MS = 25_000;

/** The list as PDF bytes. Rejects instead of hanging (see quotation-pdf/render.tsx). */
export async function renderListPdf(data: ListPdfData): Promise<Buffer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The list PDF took too long to render")), TIMEOUT_MS);
  });
  try {
    return await Promise.race([renderToBuffer(<ListDocument data={data} />), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
