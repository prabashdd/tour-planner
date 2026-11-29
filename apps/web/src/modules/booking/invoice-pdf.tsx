import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatUsd } from "@/modules/shared";
import { SECTION_LABEL, type PricedQuotation, type Section } from "@/modules/quotation";
import { LOGO_WHITE } from "./logo";

export type BankDetails = { beneficiary: string; accountType: string; bank: string; accountNo: string; branch: string; swift: string };

/** Everything an invoice or credit note shows, gathered once so a stored version can be shown or rebuilt exactly as issued. */
export type InvoiceData = {
  /** ADR 0034: the same page serves invoices and credit notes. */
  kind: "INVOICE" | "CREDIT_NOTE";
  number: string;
  version: number;
  issuedOn: string;
  quotationReference: string;
  clientName: string;
  guests: string;
  dates: string;
  agentName: string;
  agentCompany: string | null;
  /** The Agent's company address, printed under its name in "To". */
  agentCompanyAddress?: string | null;
  company: { name: string; address: string; phone: string; email: string; website: string; footer: string; accountsAddress: string; accountsEmail: string };
  priced: PricedQuotation;
  paymentTerms: string;
  note: string | null;
  /** The cities of the trip and what the price covers, in words. */
  destinations: string;
  includes: string;
  /** The exchange rate the quotation was priced at; the rupee total is printed with it when `showLkr`. */
  usdToLkr: number;
  showLkr: boolean;
  /** Null when Head Office has entered none. Printed on invoices only. */
  bank: BankDetails | null;
  /** A credit note: the invoice it is against, why, and the amount taken off. */
  credit: { invoiceNumber: string; reason: string; amountCents: number } | null;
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
  totals: { alignSelf: "flex-end", width: 250, marginTop: 12 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  grand: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1.5, borderTopColor: BRAND, marginTop: 4, paddingTop: 5 },
  grandText: { fontSize: 13, fontFamily: "Helvetica-Bold", color: BRAND },
  terms: { marginTop: 18, paddingTop: 8, borderTopWidth: 0.5, borderTopColor: LINE },
  box: { flex: 1, height: 44, borderWidth: 0.5, borderColor: MUTED, padding: 5 },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 6, fontSize: 7.5, color: MUTED, flexDirection: "row", justifyContent: "space-between" },
});

const ORDER: Section[] = ["ACCOMMODATION", "INCLUSIONS", "ARRIVAL", "SPECIAL", "TRANSPORT", "EXTRA_MILEAGE", "DRIVER_COSTS", "GUIDE", "ACTIVITIES", "TUK_TUK", "MISC"];
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const COVERS: Partial<Record<Section, string>> = {
  ACCOMMODATION: "accommodation",
  INCLUSIONS: "hotel inclusions",
  ARRIVAL: "arrival day charges",
  SPECIAL: "special requests",
  TRANSPORT: "transport",
  EXTRA_MILEAGE: "transport",
  DRIVER_COSTS: "transport",
  GUIDE: "guide",
  ACTIVITIES: "entrance fees and activities",
  TUK_TUK: "Tuk Tuk",
};

/** "Accommodation, transport, guide": what the billed lines cover, in the order of the invoice. */
export function packageIncludes(priced: Pick<PricedQuotation, "lines">): string {
  const parts = [...new Set(ORDER.filter((section) => priced.lines.some((l) => l.section === section)).map((section) => COVERS[section]).filter((x): x is string => Boolean(x)))];
  return parts.length ? parts[0]!.charAt(0).toUpperCase() + parts.join(", ").slice(1) : "";
}

/** A US-cent amount in rupees at the exchange rate, as "1,234,567.00". */
export function lkrText(cents: number, usdToLkr: number): string {
  return (Math.round(cents * usdToLkr) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function InvoiceDocument({ data }: { data: InvoiceData }) {
  const p = data.priced;
  const credit = data.kind === "CREDIT_NOTE" ? data.credit : null;
  const word = credit ? "credit note" : "invoice";
  const groups = credit ? [] : ORDER.map((section) => ({ section, lines: p.lines.filter((l) => l.section === section) })).filter((g) => g.lines.length);
  const sheet = p.basis === "SHEET";
  const company = data.company;
  const total = credit ? credit.amountCents : p.totalCents;
  const bank = data.kind === "INVOICE" && data.bank && Object.values(data.bank).some((v) => v.trim()) ? data.bank : null;
  const accountsAddress = company.accountsAddress || company.address;
  const accountsEmail = company.accountsEmail || company.email;
  return (
    <Document title={`${credit ? "Credit note" : "Invoice"} ${data.number}`} author={company.name} subject={`${credit ? "Credit note" : "Invoice"} for ${data.quotationReference}`}>
      <Page size="A4" style={s.page}>
        <View style={s.band} fixed>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute */}
          <Image src={LOGO_WHITE.src} style={s.logo} />
          <View style={s.bandRight}>
            <Text style={s.title}>{credit ? "CREDIT NOTE" : "INVOICE"}</Text>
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
              {accountsAddress ? <Text>{accountsAddress}</Text> : null}
              {company.phone ? <Text>{company.phone}</Text> : null}
              {accountsEmail ? <Text>{accountsEmail}</Text> : null}
              {company.website ? <Text>{company.website}</Text> : null}
            </View>
            <View style={s.col}>
              <Text style={s.label}>To</Text>
              <Text style={s.strong}>{data.agentCompany ?? data.agentName}</Text>
              {data.agentCompany ? <Text>{data.agentName}</Text> : null}
              {data.agentCompanyAddress ? <Text>{data.agentCompanyAddress}</Text> : null}
              <Text style={[s.label, { marginTop: 8 }]}>Tour no</Text>
              <Text>{data.quotationReference}</Text>
              {credit ? (
                <>
                  <Text style={[s.label, { marginTop: 8 }]}>Against invoice</Text>
                  <Text>{credit.invoiceNumber}</Text>
                </>
              ) : null}
            </View>
            <View style={s.col}>
              <Text style={s.label}>Guest</Text>
              <Text style={s.strong}>{data.clientName || "Guest"}</Text>
              <Text>{data.guests}</Text>
              <Text style={[s.label, { marginTop: 8 }]}>Travel dates</Text>
              <Text>{data.dates}</Text>
              {data.destinations ? (
                <>
                  <Text style={[s.label, { marginTop: 8 }]}>Destination</Text>
                  <Text>{data.destinations}</Text>
                </>
              ) : null}
            </View>
          </View>

          {!credit && data.includes ? (
            <View style={{ marginBottom: 10 }}>
              <Text style={s.label}>Package includes</Text>
              <Text>{data.includes}</Text>
            </View>
          ) : null}

          {data.note ? (
            <View style={{ marginBottom: 10 }}>
              <Text style={s.label}>About this version</Text>
              <Text>{data.note}</Text>
            </View>
          ) : null}

          <View style={s.tableHead}>
            <Text style={[s.th, s.cItem]}>{credit ? "Description" : "Item"}</Text>
            <Text style={[s.th, s.cQty]}>Nos</Text>
            <Text style={[s.th, s.cPrice]}>Rate</Text>
            <Text style={[s.th, s.cAmt]}>Amount USD</Text>
          </View>
          {credit ? (
            <View style={s.row} wrap={false}>
              <View style={s.cItem}>
                <Text>{credit.reason}</Text>
              </View>
              <Text style={s.cQty}>1</Text>
              <Text style={s.cPrice}>{formatUsd(credit.amountCents)}</Text>
              <Text style={s.cAmt}>{formatUsd(credit.amountCents)}</Text>
            </View>
          ) : null}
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
            {credit ? null : (
              <View style={s.totalRow}>
                <Text>Subtotal</Text>
                <Text>{formatUsd(p.subtotalCents)}</Text>
              </View>
            )}
            {credit || sheet ? null : (
              <View style={s.totalRow}>
                <Text>Tax ({p.taxPercent}% on guest entry fees)</Text>
                <Text>{formatUsd(p.taxCents)}</Text>
              </View>
            )}
            {credit || sheet
              ? null
              : p.discounts.map((d) => (
                  <View key={d.promotionId} style={s.totalRow}>
                    <Text>Discount: {d.name}</Text>
                    <Text>{d.type === "COMPLIMENTARY" ? "Included" : `-${formatUsd(d.cents)}`}</Text>
                  </View>
                ))}
            <View style={s.grand}>
              <Text style={s.grandText}>{credit ? "Credit total (USD)" : "Total due (USD)"}</Text>
              <Text style={s.grandText}>{formatUsd(total)}</Text>
            </View>
            {data.showLkr && data.usdToLkr > 0 ? (
              <>
                <View style={[s.totalRow, { marginTop: 4 }]}>
                  <Text>Exchange rate</Text>
                  <Text>USD 1 = {data.usdToLkr}/- LKR</Text>
                </View>
                <View style={s.totalRow}>
                  <Text style={s.strong}>{credit ? "Credit total in LKR" : "Total amount in LKR"}</Text>
                  <Text style={s.strong}>{lkrText(total, data.usdToLkr)}</Text>
                </View>
              </>
            ) : null}
          </View>

          {bank ? (
            <View style={s.terms} wrap={false}>
              <Text style={s.label}>Bank details</Text>
              {bank.beneficiary ? <Text>Beneficiary: {bank.beneficiary}</Text> : null}
              {bank.accountType ? <Text>Account type: {bank.accountType}</Text> : null}
              {bank.bank ? <Text>Bank: {bank.bank}</Text> : null}
              {bank.accountNo ? <Text>Account no: {bank.accountNo}</Text> : null}
              {bank.branch ? <Text>Branch: {bank.branch}</Text> : null}
              {bank.swift ? <Text>SWIFT code: {bank.swift}</Text> : null}
            </View>
          ) : null}

          <View style={s.terms} wrap={false}>
            {credit ? null : (
              <>
                <Text style={s.label}>Payment</Text>
                <Text>{data.paymentTerms || "Payment terms as agreed with Head Office."}</Text>
                <Text style={[s.small, { marginTop: 4 }]}>This invoice is a record of the amount owed. Payments are not taken or processed in this system.</Text>
              </>
            )}
            <View style={{ flexDirection: "row", gap: 24, marginTop: credit ? 0 : 8 }}>
              <View style={s.box}>
                <Text style={s.label}>Authorised signatory</Text>
              </View>
              <View style={s.box}>
                <Text style={s.label}>Company seal</Text>
              </View>
            </View>
            <Text style={[s.small, { marginTop: 6 }]}>This is a system-generated {word}.</Text>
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

/** The invoice or credit note as PDF bytes. */
export async function renderInvoicePdf(data: InvoiceData): Promise<Buffer> {
  return renderToBuffer(<InvoiceDocument data={data} />);
}
