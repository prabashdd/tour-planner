import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatUsd } from "@/modules/shared";
import { SECTION_LABEL, type PricedQuotation, type Section } from "@/modules/quotation";
import { LOGO_WHITE } from "./logo";

/** Everything an invoice shows, gathered once so a stored version can be shown or rebuilt exactly as issued. */
export type InvoiceData = {
  number: string;
  version: number;
  issuedOn: string;
  quotationReference: string;
  clientName: string;
  guests: string;
  dates: string;
  agentName: string;
  agentCompany: string | null;
  company: { name: string; address: string; phone: string; email: string; website: string; footer: string };
  priced: PricedQuotation;
  paymentTerms: string;
  note: string | null;
};

const BRAND = "#C41E3A";
const INK = "#1b1b1f";
const MUTED = "#6b6b76";
const LINE = "#e3e3e8";

const s = StyleSheet.create({
  page: { paddingBottom: 56, fontFamily: "Helvetica", fontSize: 9, color: INK },
  band: { backgroundColor: BRAND, paddingHorizontal: 36, paddingVertical: 18, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { width: 110, height: 76 },
  bandRight: { color: "#ffffff", textAlign: "right" },
  title: { fontSize: 22, fontFamily: "Helvetica-Bold", color: "#ffffff" },
  bandSmall: { fontSize: 9, color: "#ffffff", marginTop: 3 },
  body: { paddingHorizontal: 36, paddingTop: 20 },
  cols: { flexDirection: "row", gap: 24, marginBottom: 16 },
  col: { flex: 1 },
  label: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 2, fontFamily: "Helvetica-Bold" },
  strong: { fontFamily: "Helvetica-Bold" },
  small: { fontSize: 8, color: MUTED },
  tableHead: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 4, marginTop: 6 },
  th: { fontSize: 7.5, fontFamily: "Helvetica-Bold", textTransform: "uppercase", color: MUTED },
  section: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#f4f4f6", paddingVertical: 3, paddingHorizontal: 4, marginTop: 8 },
  sectionText: { fontSize: 8, fontFamily: "Helvetica-Bold", textTransform: "uppercase" },
  row: { flexDirection: "row", paddingVertical: 3, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: LINE },
  cItem: { flex: 1 },
  cQty: { width: 36, textAlign: "right" },
  cPrice: { width: 60, textAlign: "right" },
  cAmt: { width: 66, textAlign: "right" },
  totals: { alignSelf: "flex-end", width: 230, marginTop: 12 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  grand: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1.5, borderTopColor: BRAND, marginTop: 4, paddingTop: 5 },
  grandText: { fontSize: 13, fontFamily: "Helvetica-Bold", color: BRAND },
  terms: { marginTop: 18, paddingTop: 8, borderTopWidth: 0.5, borderTopColor: LINE },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 6, fontSize: 7.5, color: MUTED, flexDirection: "row", justifyContent: "space-between" },
});

const ORDER: Section[] = ["ACCOMMODATION", "INCLUSIONS", "TRANSPORT", "EXTRA_MILEAGE", "DRIVER_COSTS", "GUIDE", "ACTIVITIES", "TUK_TUK", "MISC"];
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function InvoiceDocument({ data }: { data: InvoiceData }) {
  const p = data.priced;
  const groups = ORDER.map((section) => ({ section, lines: p.lines.filter((l) => l.section === section) })).filter((g) => g.lines.length);
  const sheet = p.basis === "SHEET";
  const company = data.company;
  return (
    <Document title={`Invoice ${data.number}`} author={company.name} subject={`Invoice for ${data.quotationReference}`}>
      <Page size="A4" style={s.page}>
        <View style={s.band} fixed>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute */}
          <Image src={LOGO_WHITE.src} style={s.logo} />
          <View style={s.bandRight}>
            <Text style={s.title}>INVOICE</Text>
            <Text style={s.bandSmall}>
              {data.number}
              {data.version > 1 ? ` (version ${data.version})` : ""}
            </Text>
            <Text style={s.bandSmall}>Issued {data.issuedOn}</Text>
          </View>
        </View>

        <View style={s.body}>
          <View style={s.cols}>
            <View style={s.col}>
              <Text style={s.label}>From</Text>
              <Text style={s.strong}>{company.name}</Text>
              {company.address ? <Text>{company.address}</Text> : null}
              {company.phone ? <Text>{company.phone}</Text> : null}
              {company.email ? <Text>{company.email}</Text> : null}
              {company.website ? <Text>{company.website}</Text> : null}
            </View>
            <View style={s.col}>
              <Text style={s.label}>Booked by</Text>
              <Text style={s.strong}>{data.agentCompany ?? data.agentName}</Text>
              {data.agentCompany ? <Text>{data.agentName}</Text> : null}
              <Text style={[s.label, { marginTop: 8 }]}>Reference</Text>
              <Text>{data.quotationReference}</Text>
            </View>
            <View style={s.col}>
              <Text style={s.label}>Guest</Text>
              <Text style={s.strong}>{data.clientName || "Guest"}</Text>
              <Text>{data.guests}</Text>
              <Text style={[s.label, { marginTop: 8 }]}>Travel dates</Text>
              <Text>{data.dates}</Text>
            </View>
          </View>

          {data.note ? (
            <View style={{ marginBottom: 10 }}>
              <Text style={s.label}>About this version</Text>
              <Text>{data.note}</Text>
            </View>
          ) : null}

          <View style={s.tableHead}>
            <Text style={[s.th, s.cItem]}>Item</Text>
            <Text style={[s.th, s.cQty]}>Qty</Text>
            <Text style={[s.th, s.cPrice]}>Price</Text>
            <Text style={[s.th, s.cAmt]}>Amount</Text>
          </View>
          {groups.map((g) => (
            <View key={g.section}>
              <View style={s.section} wrap={false}>
                <Text style={s.sectionText}>{SECTION_LABEL[g.section]}</Text>
                <Text style={s.sectionText}>{formatUsd(g.lines.reduce((sum, l) => sum + l.sellCents, 0))}</Text>
              </View>
              {g.lines.map((l) => (
                <View key={l.key} style={s.row} wrap={false}>
                  <View style={s.cItem}>
                    <Text>{l.label}</Text>
                    {l.detail ? <Text style={s.small}>{l.detail}</Text> : null}
                  </View>
                  <Text style={s.cQty}>{qty(l.quantity)}</Text>
                  <Text style={s.cPrice}>{formatUsd(l.quantity ? Math.round(l.sellCents / l.quantity) : l.sellCents)}</Text>
                  <Text style={s.cAmt}>{formatUsd(l.sellCents)}</Text>
                </View>
              ))}
            </View>
          ))}

          <View style={s.totals} wrap={false}>
            <View style={s.totalRow}>
              <Text>Subtotal</Text>
              <Text>{formatUsd(p.subtotalCents)}</Text>
            </View>
            {sheet ? null : (
              <View style={s.totalRow}>
                <Text>Tax ({p.taxPercent}% on guest entry fees)</Text>
                <Text>{formatUsd(p.taxCents)}</Text>
              </View>
            )}
            {sheet
              ? null
              : p.discounts.map((d) => (
                  <View key={d.promotionId} style={s.totalRow}>
                    <Text>Discount: {d.name}</Text>
                    <Text>{d.type === "COMPLIMENTARY" ? "Included" : `-${formatUsd(d.cents)}`}</Text>
                  </View>
                ))}
            <View style={s.grand}>
              <Text style={s.grandText}>Total due (USD)</Text>
              <Text style={s.grandText}>{formatUsd(p.totalCents)}</Text>
            </View>
          </View>

          <View style={s.terms} wrap={false}>
            <Text style={s.label}>Payment</Text>
            <Text>{data.paymentTerms || "Payment terms as agreed with Head Office."}</Text>
            <Text style={[s.small, { marginTop: 4 }]}>This invoice is a record of the amount owed. Payments are not taken or processed in this system.</Text>
          </View>
        </View>

        <View style={s.footer} fixed>
          <Text>{company.footer || company.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** The invoice as PDF bytes. */
export async function renderInvoicePdf(data: InvoiceData): Promise<Buffer> {
  return renderToBuffer(<InvoiceDocument data={data} />);
}
