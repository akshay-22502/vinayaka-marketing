import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import {
  amountInWords,
  containerText,
  incotermText,
  moneyText,
  quantityText,
  quotationSums,
  taxLabel,
  termLines,
  unitPriceText,
  itemTitle,
  lineAmount,
  type QuotationItemRow,
  type QuotationRow,
} from "@/lib/admin/quotations";
import { formatDate } from "@/lib/format";
import { EMBLEM_ASPECT, EMBLEM_PNG } from "./emblem";
import { pdfText } from "./text";

// A quotation as an A4 portrait PDF: our letterhead, who it is for, one price line per product
// with the totals and the amount in words, payment and delivery terms, the numbered terms, a
// signature block, then for each product its description, features, the quoted grades'
// specifications and the applications, all from the catalogue. Built with the PDF standard fonts (Helvetica), so every
// text goes through pdfText(), which keeps it to the characters those fonts have.

const NAVY = "#253F70";
const ORANGE = "#D97A3A";
const INK = "#0F172A";
const SLATE = "#475569";
const LINE = "#CBD5E1";
const TINT = "#F1F5F9";

/** One product on the quotation, for the "About the products" pages. */
export type QuotationPdfProduct = {
  id: string;
  name: string;
  category: string;
  summary: string;
  overview: string;
  features: string[];
  /** The quoted grades' codes, one column each in the specification table. */
  grades: string[];
  /** Each property with one value per quoted grade. */
  specs: { name: string; unit: string; test_method: string; values: string[] }[];
  applications: { name: string; summary: string }[];
};

export type QuotationPdfCompany = {
  name: string;
  address: string;
  indiaPhone: string;
  uaePhone: string;
  email: string;
  website: string;
};

export type QuotationPdfData = {
  quote: QuotationRow;
  items: QuotationItemRow[];
  products: QuotationPdfProduct[];
  company: QuotationPdfCompany;
};

const styles = StyleSheet.create({
  page: { paddingTop: 34, paddingBottom: 54, paddingHorizontal: 0, fontFamily: "Helvetica", fontSize: 9, color: INK, lineHeight: 1.35 },
  band: { marginTop: -34, backgroundColor: NAVY, paddingHorizontal: 36, paddingVertical: 18, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { flexDirection: "row", alignItems: "center", flexShrink: 1, marginRight: 16 },
  brandName: { color: "#FFFFFF", fontSize: 13, letterSpacing: 1, marginLeft: 10, flexShrink: 1 },
  bandTitle: { color: "#FFFFFF", fontFamily: "Helvetica-Bold", fontSize: 22, lineHeight: 1.1, textAlign: "right" },
  bandNumber: { color: "#FFFFFF", fontSize: 10, lineHeight: 1.1, textAlign: "right", marginTop: 4 },
  accent: { height: 4, backgroundColor: ORANGE },
  body: { paddingHorizontal: 36, paddingTop: 16 },
  metaRow: { flexDirection: "row", borderWidth: 1, borderColor: LINE, borderRadius: 3 },
  metaCell: { flex: 1, paddingVertical: 6, paddingHorizontal: 8 },
  metaCellBorder: { borderLeftWidth: 1, borderLeftColor: LINE },
  label: { fontSize: 7.5, color: SLATE, textTransform: "uppercase", letterSpacing: 0.6 },
  metaValue: { fontFamily: "Helvetica-Bold", fontSize: 10, marginTop: 1 },
  parties: { flexDirection: "row", marginTop: 10 },
  party: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 3, padding: 9 },
  partyGap: { width: 10 },
  partyName: { fontFamily: "Helvetica-Bold", fontSize: 11, color: NAVY, marginTop: 3, marginBottom: 2 },
  sectionTitle: { fontFamily: "Helvetica-Bold", fontSize: 10.5, color: NAVY, marginTop: 13, marginBottom: 6, paddingBottom: 3, borderBottomWidth: 1.5, borderBottomColor: ORANGE },
  table: { borderWidth: 1, borderColor: LINE },
  headRow: { flexDirection: "row", backgroundColor: NAVY },
  headCell: { color: "#FFFFFF", fontFamily: "Helvetica-Bold", fontSize: 8, paddingVertical: 5, paddingHorizontal: 6 },
  row: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
  cell: { paddingVertical: 6, paddingHorizontal: 6 },
  specCell: { paddingVertical: 3, paddingHorizontal: 6 },
  colNo: { width: 26, textAlign: "center" },
  colProduct: { flex: 1 },
  colQty: { width: 74, textAlign: "right" },
  colRate: { width: 74, textAlign: "right" },
  colAmount: { width: 96, textAlign: "right" },
  bold: { fontFamily: "Helvetica-Bold" },
  muted: { color: SLATE },
  totals: { flexDirection: "row", justifyContent: "flex-end", marginTop: 0 },
  totalsBox: { width: 244, borderWidth: 1, borderTopWidth: 0, borderColor: LINE },
  totalsRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, paddingHorizontal: 6 },
  totalsRowBorder: { borderTopWidth: 1, borderTopColor: LINE },
  grandRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, paddingHorizontal: 6, backgroundColor: NAVY },
  grandText: { color: "#FFFFFF", fontFamily: "Helvetica-Bold", fontSize: 10.5 },
  words: { marginTop: 6, fontSize: 8.5 },
  termsGrid: { borderWidth: 1, borderColor: LINE },
  termsRow: { flexDirection: "row" },
  termsCell: { flex: 1, paddingVertical: 5, paddingHorizontal: 8 },
  termsValueText: { fontFamily: "Helvetica-Bold", marginTop: 1 },
  numbered: { flexDirection: "row", marginBottom: 2, fontSize: 8.5 },
  number: { width: 14, color: SLATE },
  sign: { flexDirection: "row", justifyContent: "flex-end", marginTop: 8 },
  signBox: { width: 200, alignItems: "flex-start" },
  signLine: { marginTop: 24, borderTopWidth: 1, borderTopColor: INK, width: 200, paddingTop: 3 },
  productName: { fontFamily: "Helvetica-Bold", fontSize: 13, color: NAVY },
  paragraph: { marginTop: 5 },
  bulletRow: { flexDirection: "row", marginTop: 2 },
  bullet: { width: 10, color: ORANGE, fontFamily: "Helvetica-Bold" },
  appRow: { flexDirection: "row", paddingVertical: 5, borderTopWidth: 1, borderTopColor: LINE },
  appName: { width: 140, fontFamily: "Helvetica-Bold", color: NAVY, paddingRight: 8 },
  // Placed from the top: a page-number text placed from the bottom of a padded page is not drawn.
  pageNumber: { position: "absolute", top: 805, left: 300, right: 36, fontSize: 7.5, color: SLATE, textAlign: "right" },
  footer: { position: "absolute", left: 36, right: 36, bottom: 20, height: 22, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: SLATE, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 5 },
});

const t = pdfText;

function Meta({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return (
    <View style={first ? styles.metaCell : [styles.metaCell, styles.metaCellBorder]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.metaValue}>{t(value)}</Text>
    </View>
  );
}

function Lines({ lines }: { lines: string[] }) {
  return (
    <>
      {lines
        .filter((entry) => entry.trim())
        .map((entry, index) => (
          <Text key={index}>{t(entry)}</Text>
        ))}
    </>
  );
}

/** [a, b, c] as [[a, b], [c]]: the commercial terms are laid out two to a row. */
function pairs<T>(list: T[]): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < list.length; index += 2) rows.push(list.slice(index, index + 2));
  return rows;
}

/** Splits plain or light-markdown text into paragraphs, without the markdown marks. */
function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/__(.+?)__/g, "$1")
        .replace(/\[(.+?)\]\((.+?)\)/g, "$1")
        .replace(/\s*\n\s*/g, " ")
        .trim()
        // A paragraph in italics, as _..._ or *...*.
        .replace(/^([_*])(.+)\1$/, "$2"),
    )
    .filter(Boolean);
}

/** At most this many grade columns side by side; more grades get a second table. */
const GRADES_PER_TABLE = 4;

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < list.length; index += size) out.push(list.slice(index, index + size));
  return out;
}

/** One product's description, features, the quoted grades' specifications and applications. */
function ProductSection({ product, first }: { product: QuotationPdfProduct; first: boolean }) {
  const description = paragraphsOf(product.overview || product.summary);
  const features = product.features.filter((feature) => feature.trim());
  const gradeGroups = chunks(
    product.grades.map((grade, column) => ({ grade, column })),
    GRADES_PER_TABLE,
  );
  return (
    <View break={first} style={first ? undefined : { marginTop: 18 }}>
      {first ? <Text style={[styles.sectionTitle, { marginTop: 0 }]}>About the products</Text> : null}
      <View minPresenceAhead={80}>
        <Text style={styles.productName}>{t(product.name)}</Text>
        {product.category ? <Text style={styles.muted}>{t(product.category)}</Text> : null}
      </View>
      {product.summary && product.overview ? <Text style={[styles.paragraph, styles.bold]}>{t(product.summary)}</Text> : null}
      {description.map((paragraph, index) => (
        <Text key={index} style={styles.paragraph}>
          {t(paragraph)}
        </Text>
      ))}

      {features.length > 0 ? (
        <View>
          <Text style={[styles.bold, { marginTop: 8, color: NAVY }]} minPresenceAhead={30}>
            Key features
          </Text>
          {features.map((feature, index) => (
            <View key={index} style={styles.bulletRow} wrap={false}>
              <Text style={styles.bullet}>•</Text>
              <Text style={{ flex: 1 }}>{t(feature)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {product.specs.length > 0
        ? gradeGroups.map((group, groupIndex) => (
            <View key={groupIndex}>
              <Text style={[styles.bold, { marginTop: 10, marginBottom: 4, color: NAVY }]} minPresenceAhead={60}>
                {t(`Specifications: ${group.map((entry) => entry.grade || "quoted grade").join(", ")}`)}
              </Text>
              <View style={styles.table}>
                <View style={styles.headRow}>
                  <Text style={[styles.headCell, { flex: 1 }]}>Property</Text>
                  <Text style={[styles.headCell, { width: 100 }]}>Test method</Text>
                  {group.map((entry) => (
                    <Text key={entry.column} style={[styles.headCell, { width: 70, textAlign: "right" }]}>
                      {t(entry.grade || "Value")}
                    </Text>
                  ))}
                </View>
                {product.specs
                  .filter((spec) => group.some((entry) => (spec.values[entry.column] ?? "").trim() !== ""))
                  .map((spec, index) => (
                    <View key={index} style={[styles.row, index % 2 === 1 ? { backgroundColor: TINT } : {}]} wrap={false}>
                      <Text style={[styles.specCell, { flex: 1 }]}>{t(spec.unit ? `${spec.name} (${spec.unit})` : spec.name)}</Text>
                      <Text style={[styles.specCell, styles.muted, { width: 100 }]}>{t(spec.test_method || "-")}</Text>
                      {group.map((entry) => (
                        <Text key={entry.column} style={[styles.specCell, styles.bold, { width: 70, textAlign: "right" }]}>
                          {t(spec.values[entry.column] || "-")}
                        </Text>
                      ))}
                    </View>
                  ))}
              </View>
            </View>
          ))
        : null}

      {product.applications.length > 0 ? (
        <View>
          <Text style={[styles.bold, { marginTop: 10, marginBottom: 2, color: NAVY }]} minPresenceAhead={50}>
            Applications
          </Text>
          {product.applications.map((application, index) => (
            <View key={index} style={index === 0 ? [styles.appRow, { borderTopWidth: 0 }] : styles.appRow} wrap={false}>
              <Text style={styles.appName}>{t(application.name)}</Text>
              <Text style={{ flex: 1 }}>{t(application.summary)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function QuotationDocument({ data }: { data: QuotationPdfData }) {
  const { quote, items, products, company } = data;
  const currency = quote.currency;
  const sums = quotationSums(items, quote.tax_percent);
  const terms = termLines(quote.terms);
  const categoryOf = new Map(products.map((product) => [product.id, product.category]));
  const subject = items.length === 1 ? itemTitle(items[0]) : `${items.length} products`;
  const commercial: [string, string][] = [
    ["Payment terms", quote.payment_terms],
    ["Incoterm", incotermText(quote)],
    ["Port of loading", quote.port_of_loading],
    ["Port of discharge", quote.port_of_discharge],
    ["Production time", quote.production_time],
    ["Delivery time", quote.delivery_time],
    ["Delivery terms", quote.delivery_terms],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));

  return (
    <Document title={t(`Quotation ${quote.quote_number}`)} author={t(company.name)} subject={t(`${subject} for ${quote.company}`)} creator={t(company.name)} producer={t(company.name)}>
      <Page size="A4" orientation="portrait" style={styles.page}>
        <View style={styles.footer} fixed>
          <Text>{t(`${company.name}  |  ${company.website}  |  ${company.email}`)}</Text>
        </View>
        <Text
          style={styles.pageNumber}
          fixed
          render={({ pageNumber, totalPages }) => `${t(quote.quote_number)}  |  Page ${pageNumber} of ${totalPages}`}
        />
        <View style={styles.band}>
          <View style={styles.brand}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image, not an HTML img */}
            <Image src={EMBLEM_PNG} style={{ height: 46, width: 46 * EMBLEM_ASPECT }} />
            <Text style={styles.brandName}>{t(company.name)}</Text>
          </View>
          <View>
            <Text style={styles.bandTitle}>QUOTATION</Text>
            <Text style={styles.bandNumber}>{t(quote.quote_number)}</Text>
          </View>
        </View>
        <View style={styles.accent} />

        <View style={styles.body}>
          <View style={styles.metaRow}>
            <Meta first label="Quotation no." value={quote.quote_number} />
            <Meta label="Date" value={formatDate(quote.quote_date)} />
            <Meta label="Valid until" value={quote.valid_until ? formatDate(quote.valid_until) : "-"} />
            <Meta label="Currency" value={currency} />
          </View>

          <View style={styles.parties}>
            <View style={styles.party}>
              <Text style={styles.label}>Quotation for</Text>
              <Text style={styles.partyName}>{t(quote.company)}</Text>
              <Lines
                lines={[
                  quote.contact_person ? `Attn: ${quote.contact_person}` : "",
                  ...quote.address.split(/\r?\n/),
                  quote.phone ? `Tel: ${quote.phone}` : "",
                  quote.email ? `Email: ${quote.email}` : "",
                ]}
              />
            </View>
            <View style={styles.partyGap} />
            <View style={styles.party}>
              <Text style={styles.label}>From</Text>
              <Text style={styles.partyName}>{t(company.name)}</Text>
              <Lines
                lines={[
                  company.address,
                  company.indiaPhone ? `Tel (India): ${company.indiaPhone}` : "",
                  company.uaePhone ? `Tel (UAE): ${company.uaePhone}` : "",
                  company.email ? `Email: ${company.email}` : "",
                  company.website,
                ]}
              />
            </View>
          </View>

          <Text style={styles.sectionTitle}>Price</Text>
          <View style={styles.table}>
            <View style={styles.headRow} fixed={false}>
              <Text style={[styles.headCell, styles.colNo]}>#</Text>
              <Text style={[styles.headCell, styles.colProduct]}>Product and specification</Text>
              <Text style={[styles.headCell, styles.colQty]}>Quantity (m²)</Text>
              <Text style={[styles.headCell, styles.colRate]}>{`Rate (${currency}/m²)`}</Text>
              <Text style={[styles.headCell, styles.colAmount]}>{`Amount (${currency})`}</Text>
            </View>
            {items.map((item, index) => (
              <View key={item.id} style={styles.row} wrap={false}>
                <Text style={[styles.cell, styles.colNo]}>{index + 1}</Text>
                <View style={[styles.cell, styles.colProduct]}>
                  <Text style={styles.bold}>{t(itemTitle(item))}</Text>
                  {item.product_id && categoryOf.get(item.product_id) ? <Text style={styles.muted}>{t(categoryOf.get(item.product_id))}</Text> : null}
                  {item.specification ? <Text style={{ marginTop: 2 }}>{t(item.specification)}</Text> : null}
                  {containerText(item, currency) ? <Text style={{ marginTop: 2 }}>{t(containerText(item, currency))}</Text> : null}
                </View>
                <Text style={[styles.cell, styles.colQty]}>{quantityText(Number(item.quantity_sqm), currency)}</Text>
                <Text style={[styles.cell, styles.colRate]}>{unitPriceText(Number(item.price_per_sqm), currency)}</Text>
                <Text style={[styles.cell, styles.colAmount, styles.bold]}>{moneyText(lineAmount(item), currency).replace(`${currency} `, "")}</Text>
              </View>
            ))}
          </View>
          <View style={styles.totals} wrap={false}>
            <View style={styles.totalsBox}>
              {sums.tax !== null ? (
                <>
                  <View style={styles.totalsRow}>
                    <Text>Amount before tax</Text>
                    <Text>{moneyText(sums.amount, currency)}</Text>
                  </View>
                  <View style={[styles.totalsRow, styles.totalsRowBorder]}>
                    <Text>{t(taxLabel(currency, quote.tax_percent ?? 0))}</Text>
                    <Text>{moneyText(sums.tax, currency)}</Text>
                  </View>
                </>
              ) : null}
              <View style={styles.grandRow}>
                <Text style={styles.grandText}>{sums.tax !== null ? "Total" : "Total (before tax)"}</Text>
                <Text style={styles.grandText}>{moneyText(sums.total, currency)}</Text>
              </View>
            </View>
          </View>
          <Text style={styles.words}>
            <Text style={styles.bold}>Amount in words: </Text>
            {t(amountInWords(sums.total, currency))}
          </Text>

          {commercial.length > 0 ? (
            <View wrap={false}>
              <Text style={styles.sectionTitle}>Commercial terms</Text>
              <View style={styles.termsGrid}>
                {pairs(commercial).map((pair, row) => (
                  <View key={row} style={row === 0 ? styles.termsRow : [styles.termsRow, styles.totalsRowBorder]} wrap={false}>
                    {pair.map(([label, value], column) => (
                      <View key={label} style={column === 0 ? styles.termsCell : [styles.termsCell, styles.metaCellBorder]}>
                        <Text style={styles.label}>{label}</Text>
                        <Text style={styles.termsValueText}>{t(value)}</Text>
                      </View>
                    ))}
                    {pair.length === 1 ? <View style={[styles.termsCell, styles.metaCellBorder]} /> : null}
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {terms.length > 0 ? (
            <View>
              <Text style={styles.sectionTitle} minPresenceAhead={40}>
                Terms and conditions
              </Text>
              {terms.map((term, index) => (
                <View key={index} style={styles.numbered} wrap={false}>
                  <Text style={styles.number}>{`${index + 1}.`}</Text>
                  <Text style={{ flex: 1 }}>{t(term)}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.sign} wrap={false}>
            <View style={styles.signBox}>
              <Text style={styles.bold}>{t(`For ${company.name}`)}</Text>
              <Text style={styles.signLine}>Authorised signatory</Text>
            </View>
          </View>

          {products.map((product, index) => (
            <ProductSection key={product.id} product={product} first={index === 0} />
          ))}
        </View>

      </Page>
    </Document>
  );
}
