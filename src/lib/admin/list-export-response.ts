import "server-only";
import { formatDateTimeIst } from "@/lib/format";
import { renderListPdf } from "@/lib/list-pdf/render";
import { XLSX_CONTENT_TYPE, buildXlsx, sheetName } from "@/lib/xlsx";
import { tableFor, type ExportFormat, type ExportTable } from "./list-export";

/** The download of a list: an .xlsx or a .pdf, always saved as a file (so phones keep it in Downloads). */
export async function listExportResponse(table: ExportTable, format: ExportFormat, fileName: string): Promise<Response> {
  const shaped = tableFor(table, format);
  let body: Buffer;
  try {
    body =
      format === "xlsx"
        ? buildXlsx({ name: sheetName(shaped.title), columns: shaped.columns, rows: shaped.rows })
        : await renderListPdf({ table: shaped, madeOn: formatDateTimeIst(new Date().toISOString()) });
  } catch (error) {
    console.error(`List export (${format}) failed`, error);
    return new Response("The file could not be made. Please try again in a minute, or tell us if it keeps happening.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": format === "xlsx" ? XLSX_CONTENT_TYPE : "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
