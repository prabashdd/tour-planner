import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import { Band, Field, Footer, kit, LINE, longDate, MUTED, weekdayDate } from "./pdf-kit";
import type { VisitRow } from "./technical-visits";

/**
 * The list of technical visits a trip makes (ADR 0065), in the grid of the office's paper shopping list: the type, the place with its address and telephone, and
 * two empty boxes for the amount and the company's seal. The red letterhead band is the one every booking document carries. It shows no price.
 */
export type TechnicalVisitsData = {
  reference: string;
  paxName: string;
  driverName: string;
  startDate: string;
  endDate: string;
  company: { name: string; footer: string };
  rows: VisitRow[];
};

const W = { type: 102, amount: 74, seal: 96 };
const cell = { borderRightWidth: 0.5, borderBottomWidth: 0.5, borderColor: MUTED, padding: 5 } as const;

function Grid({ rows }: { rows: VisitRow[] }) {
  return (
    <View style={{ borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: MUTED, marginTop: 6 }}>
      <View style={kit.row} fixed>
        <Text style={[cell, kit.strong, { width: W.type }]}>Type</Text>
        <Text style={[cell, kit.strong, { flex: 1 }]}>Place</Text>
        <Text style={[cell, kit.strong, { width: W.amount }]}>Amount</Text>
        <Text style={[cell, kit.strong, { width: W.seal }]}>Company Seal</Text>
      </View>
      {rows.map((r, i) => {
        const first = i === 0 || rows[i - 1]!.category !== r.category;
        const last = i === rows.length - 1 || rows[i + 1]!.category !== r.category;
        return (
          <View key={`${r.date}-${r.name}`} style={[kit.row, { minHeight: 46 }]} wrap={false}>
            {/* the type is written once for its places, as on the paper list */}
            <View style={[cell, { width: W.type, borderBottomWidth: last ? 0.5 : 0 }]}>
              <Text style={kit.strong}>{first ? r.category : ""}</Text>
            </View>
            <View style={[cell, { flex: 1 }]}>
              <Text style={kit.strong}>{r.name}</Text>
              {r.address ? <Text>{r.address}</Text> : r.location ? <Text>{r.location}</Text> : null}
              {r.phone ? <Text>Tel: {r.phone}</Text> : null}
              <Text style={kit.small}>Visit on {weekdayDate(r.date)}</Text>
            </View>
            <View style={[cell, { width: W.amount }]} />
            <View style={[cell, { width: W.seal }]} />
          </View>
        );
      })}
    </View>
  );
}

export function TechnicalVisitsDocument({ data }: { data: TechnicalVisitsData }) {
  return (
    <Document title={`Technical visits ${data.reference}`} author={data.company.name} subject={`Technical visits for ${data.reference}`}>
      <Page size="A4" style={kit.page}>
        <Band title="TECHNICAL VISITS" lines={[data.reference]} />
        <View style={kit.body}>
          <View style={kit.row}>
            <Field label="Pax name" width="55%">
              {data.paxName}
            </Field>
            <Field label="Driver / Guide" width="45%">
              {data.driverName}
            </Field>
          </View>
          <View style={kit.row}>
            <Field label="Date" width="55%">
              {`${longDate(data.startDate)} to ${longDate(data.endDate)}`}
            </Field>
            <Field label="Tour no" width="45%">
              {data.reference}
            </Field>
          </View>
          <Grid rows={data.rows} />
          <View style={{ marginTop: 30, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 8, width: 220 }} wrap={false}>
            <Text style={kit.strong}>Approved by :</Text>
            <View style={{ height: 34 }} />
            <Text>Managing Director</Text>
            <Text>{data.company.name}</Text>
          </View>
        </View>
        <Footer company={data.company.name} note={data.company.footer} />
      </Page>
    </Document>
  );
}

export async function renderTechnicalVisitsPdf(data: TechnicalVisitsData): Promise<Buffer> {
  return renderToBuffer(<TechnicalVisitsDocument data={data} />);
}
