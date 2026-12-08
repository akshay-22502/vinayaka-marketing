import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ExportTable } from "@/lib/admin/list-export";
import { LOGO_ASPECT, LOGO_WHITE_PNG } from "@/lib/quotation-pdf/logo";
import { pdfText } from "@/lib/quotation-pdf/text";

// A buyers or suppliers list as an A4 landscape PDF: the TerraTechBharat band, the list's name,
// the filters it was made with and the count, then one table row per company. The column header
// repeats on every page. Built with the PDF standard fonts, so every text goes through pdfText().

const NAVY = "#253F70";
const ORANGE = "#D97A3A";
const INK = "#0F172A";
const SLATE = "#475569";
const LINE = "#CBD5E1";
const TINT = "#F1F5F9";

const styles = StyleSheet.create({
  page: { paddingTop: 28, paddingBottom: 40, paddingHorizontal: 28, fontFamily: "Helvetica", fontSize: 8, color: INK, lineHeight: 1.3 },
  band: { marginTop: -28, marginHorizontal: -28, backgroundColor: NAVY, paddingHorizontal: 28, paddingVertical: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bandTitle: { color: "#FFFFFF", fontFamily: "Helvetica-Bold", fontSize: 16, lineHeight: 1.1, textAlign: "right" },
  bandSub: { color: "#FFFFFF", fontSize: 8.5, lineHeight: 1.1, textAlign: "right", marginTop: 4 },
  accent: { height: 3, backgroundColor: ORANGE, marginHorizontal: -28, marginBottom: 10 },
  summary: { fontSize: 8.5, color: SLATE, marginBottom: 8 },
  table: { borderWidth: 1, borderColor: LINE },
  headRow: { flexDirection: "row", backgroundColor: NAVY },
  headCell: { color: "#FFFFFF", fontFamily: "Helvetica-Bold", fontSize: 8, paddingVertical: 4, paddingHorizontal: 4 },
  row: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
  rowTint: { backgroundColor: TINT },
  cell: { paddingVertical: 4, paddingHorizontal: 4 },
  first: { fontFamily: "Helvetica-Bold", color: NAVY },
  empty: { padding: 12, color: SLATE },
  footer: { position: "absolute", left: 28, right: 28, bottom: 16, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: SLATE, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 4 },
});

const t = pdfText;

/**
 * Words are never split with a hyphen: emails and web addresses must stay copyable. A word wider
 * than its column still breaks, at the column edge.
 */
const noHyphens = (word: string) => [word];

export type ListPdfData = { table: ExportTable; madeOn: string };

export function ListDocument({ data }: { data: ListPdfData }) {
  const { table, madeOn } = data;
  const total = table.columns.reduce((sum, column) => sum + (column.pdf ?? 0), 0) || 1;
  const widths = table.columns.map((column) => `${((column.pdf ?? 0) / total) * 100}%`);
  const count = `${table.rows.length} ${table.rows.length === 1 ? "company" : "companies"}`;
  return (
    <Document title={`TerraTechBharat ${table.title}`} author="TerraTechBharat">
      <Page size="A4" orientation="landscape" style={styles.page} wrap>
        <View style={styles.band}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image, not an HTML img */}
          <Image src={LOGO_WHITE_PNG} style={{ width: 150, height: 150 / LOGO_ASPECT }} />
          <View>
            <Text style={styles.bandTitle}>{t(table.title)}</Text>
            <Text style={styles.bandSub}>
              {count} · {t(madeOn)}
            </Text>
          </View>
        </View>
        <View style={styles.accent} />
        <Text style={styles.summary}>{table.filterSummary ? `Filters: ${t(table.filterSummary)}` : "All companies, no filters"}</Text>

        <View style={styles.table}>
          <View style={styles.headRow} fixed>
            {table.columns.map((column, index) => (
              <Text key={column.header} style={[styles.headCell, { width: widths[index] }]}>
                {t(column.header)}
              </Text>
            ))}
          </View>
          {table.rows.length === 0 ? <Text style={styles.empty}>No companies match these filters.</Text> : null}
          {table.rows.map((row, rowIndex) => (
            <View key={rowIndex} style={rowIndex % 2 === 1 ? [styles.row, styles.rowTint] : styles.row} wrap={false}>
              {row.map((value, index) => (
                <Text key={index} hyphenationCallback={noHyphens} style={index === 0 ? [styles.cell, styles.first, { width: widths[index] }] : [styles.cell, { width: widths[index] }]}>
                  {t(value)}
                </Text>
              ))}
            </View>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text>TerraTechBharat · {t(table.title)} · Private, for internal use</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
