import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import { ItineraryDocument } from "./itinerary-pdf";
import { lines, orderReference, type ActivityInfo, type DocumentContext, type DocumentSpec, type StayInfo } from "./doc-context";
import { Anchor, Band, Field, Footer, INK, kit, LINE, longDate, MUTED, weekdayDate } from "./pdf-kit";

const KIND = { ADULT: "adult", KID: "child", INFANT: "infant" } as const;

function Doc({ title, ctx, children }: { title: string; ctx: DocumentContext; children: React.ReactNode }) {
  return (
    <Document title={`${title} ${ctx.reference}`} author={ctx.company.name} subject={`${title} for ${ctx.reference}`}>
      {children}
    </Document>
  );
}

// The Itinerary (for the client) is in itinerary-pdf.tsx (ADR 0082).

// ---------------------------------------------------------------------------------------------------------------------
// The Reservation Voucher: one per hotel, for that hotel (ADR 0028)
// ---------------------------------------------------------------------------------------------------------------------

const COUNT_COLUMNS: { key: keyof StayInfo["roomCounts"]; label: string; width: number }[] = [
  { key: "single", label: "SGL", width: 34 },
  { key: "double", label: "DBL/TWN", width: 52 },
  { key: "triple", label: "TRPL", width: 38 },
  { key: "family", label: "Family", width: 42 },
];

/** What is printed at the foot of a voucher: who issued it and when, as the hotel order has it. */
const printedLine = (ctx: DocumentContext) => [ctx.company.footer || ctx.company.name, ctx.printedBy?.name ? `Printed by ${ctx.printedBy.name}` : "", ctx.printedAt ? `Printed ${ctx.printedAt}` : ""].filter(Boolean).join(" · ");

export function ReservationVoucherDocument({ ctx, stay, version = 1 }: { ctx: DocumentContext; stay: StayInfo; version?: number }) {
  const reference = orderReference(ctx.docs.orderReferenceFormat, { ref: ctx.reference, position: stay.position, confirmedIso: ctx.confirmedIso });
  const c = stay.confirmation;
  const remarks = [...(c ? lines(c.remarks) : []), ...(ctx.requests ? [ctx.requests] : []), ...(stay.inclusions.length ? [`Hotel inclusions: ${stay.inclusions.join(", ")}`] : [])];
  const contact = [ctx.company.phone ? `Tel ${ctx.company.phone}` : "", ctx.company.fax ? `Fax ${ctx.company.fax}` : "", ctx.company.website].filter(Boolean).join("  ·  ");
  // The company's own address and the two Serene addresses from Settings, each once.
  const emails = [ctx.company.email, ...ctx.docs.voucherEmails].map((e) => e.trim()).filter((e, i, all) => e && all.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i);
  const meals = [stay.mealPlan, ...(stay.dietary.length ? [`Dietary needs: ${stay.dietary.join("; ")}`] : [])].filter(Boolean).join(". ");
  return (
    <Doc title={`Reservation voucher: ${stay.property}`} ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="RESERVATION VOUCHER" lines={[reference, ...(version > 1 ? [`Version ${version}`] : []), `Confirmed ${ctx.confirmedOn}`]} />
        <View style={kit.body}>
          <View style={{ marginBottom: 12 }}>
            <Text style={kit.strong}>{ctx.company.name}</Text>
            {ctx.company.address ? <Text style={kit.small}>{ctx.company.address}</Text> : null}
            {contact ? <Text style={kit.small}>{contact}</Text> : null}
            {emails.length ? <Text style={kit.small}>Email: {emails.join("  ·  ")}</Text> : null}
          </View>

          <Text style={kit.eyebrow}>To</Text>
          <Text style={kit.h1}>{stay.property}</Text>
          <Text style={{ fontSize: 11, color: MUTED, marginTop: 3, marginBottom: 12 }}>
            {stay.destination} · {longDate(stay.checkIn)} to {longDate(stay.checkOut)} ({stay.nights} night{stay.nights === 1 ? "" : "s"})
          </Text>

          <View style={[kit.row, { gap: 24 }]}>
            <View style={{ flex: 1 }}>
              <Field label="Reference no">{reference}</Field>
              <Field label="Tour no">{ctx.reference}</Field>
              <Field label="Customer">{`${ctx.lead.name || ctx.clientName}${ctx.party ? ` (${ctx.party})` : ""}`}</Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Number of nights">{String(stay.nights)}</Field>
              <Field label="Check-in date">{weekdayDate(stay.checkIn)}</Field>
              <Field label="Check-out date">{weekdayDate(stay.checkOut)}</Field>
            </View>
          </View>
          <Field label="Contact">{[ctx.lead.phone, ctx.lead.email].filter(Boolean).join(" · ")}</Field>
          {meals ? <Field label="Meal preference">{meals}</Field> : null}
          {ctx.docs.confirmDays > 0 ? (
            <Text style={[kit.strong, { marginBottom: 8 }]}>
              Booking will be considered confirmed if you do not revert within {ctx.docs.confirmDays} day{ctx.docs.confirmDays === 1 ? "" : "s"}.
            </Text>
          ) : null}

          <View style={[kit.row, { borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 3, marginTop: 4 }]}>
            <Text style={[kit.label, { width: 70 }]}>Required date</Text>
            <Text style={[kit.label, { flex: 1 }]}>Room category</Text>
            <Text style={[kit.label, { width: 36 }]}>Basis</Text>
            {COUNT_COLUMNS.map((col) => (
              <Text key={col.key} style={[kit.label, { width: col.width, textAlign: "right" }]}>
                {col.label}
              </Text>
            ))}
          </View>
          {stay.nightly.map((n) => (
            <View key={n.date} style={[kit.row, { paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: LINE }]} wrap={false}>
              <Text style={{ width: 70 }}>{longDate(n.date)}</Text>
              <Text style={{ flex: 1 }}>{stay.roomType}</Text>
              <Text style={{ width: 36 }}>{n.basis || "-"}</Text>
              {COUNT_COLUMNS.map((col) => (
                <Text key={col.key} style={{ width: col.width, textAlign: "right" }}>
                  {stay.roomCounts[col.key] || "-"}
                </Text>
              ))}
            </View>
          ))}
          {stay.rooms.length ? <Text style={[kit.small, { marginTop: 4 }]}>{stay.rooms.join(" · ")}</Text> : null}
          {ctx.guests.length ? <Text style={[kit.small, { marginTop: 2 }]}>Guests: {ctx.guests.map((g) => `${g.name} (${KIND[g.kind]})`).join(", ")}</Text> : null}

          {c?.agreedRate ? <Field label="Applicable rate">{`${c.agreedRate}${c.rateApprovedBy ? `  /  rate approved by ${c.rateApprovedBy}` : ""}`}</Field> : null}

          {remarks.length ? (
            <View style={{ marginTop: 6 }}>
              <Text style={kit.label}>Remarks</Text>
              {remarks.map((r, i) => (
                <Text key={i}>{r}</Text>
              ))}
            </View>
          ) : null}

          {ctx.docs.guideRoomPolicy.length ? (
            <View style={{ marginTop: 8 }} wrap={false}>
              <Text style={kit.label}>Guide room policy</Text>
              {ctx.docs.guideRoomPolicy.map((l, i) => (
                <Text key={i}>{l}</Text>
              ))}
            </View>
          ) : null}

          {c ? (
            <View style={[kit.row, { gap: 24, marginTop: 8 }]} wrap={false}>
              <Field label="Confirmed by (hotel)" width={170}>{`${c.hotelContact}${c.reference ? `, no. ${c.reference}` : ""}`}</Field>
              <Field label="Confirmed to" width={150}>{c.managerName}</Field>
              <Field label="Confirmed date" width={100}>{longDate(c.confirmedOn)}</Field>
            </View>
          ) : null}

          <View style={{ marginTop: 10 }} wrap={false}>
            <Text style={{ marginBottom: 4 }}>Please reserve and confirm the above arrangements. Clients will arrive for the given meal against the day.</Text>
            <Text style={{ marginBottom: 4 }}>
              Payment by {ctx.company.name} for above accommodation in standard rooms (unless specified otherwise) and meals on buffet or set menu. Any other meals or extras will have to be settled by clients.
            </Text>
            <Text style={{ marginBottom: 4 }}>
              {ctx.company.vatNo ? `Your Invoice must include our VAT Registration No: ${ctx.company.vatNo} and All bills to be addressed under ${ctx.company.name}` : `All bills to be addressed under ${ctx.company.name}`}
            </Text>
            <Text style={{ marginBottom: 4 }}>
              We take note that our Terms and Conditions of business are read and understood from your end and the assigned services will be provided complying with the same.
            </Text>
            <Text>Please return duplicate duly signed as confirmation, and triplicate along with your bill.</Text>
          </View>

          <View style={[kit.rule, { marginTop: 14, paddingTop: 7 }]} wrap={false}>
            {ctx.printedBy ? (
              <Text style={kit.strong}>
                {ctx.printedBy.name}
                {ctx.printedBy.phone ? ` - ${ctx.printedBy.phone}` : ""}
              </Text>
            ) : null}
            <Text style={kit.small}>{ctx.company.name}</Text>
          </View>

          {ctx.docs.voucherContacts.length ? (
            <View style={[kit.rule, { marginTop: 10, paddingTop: 7 }]} wrap={false}>
              {ctx.docs.voucherContacts.map((row, i) => {
                const [first, ...rest] = row.split("|");
                const label = first ?? "";
                const value = rest.join("|").trim();
                return (
                  <Text key={i} style={{ marginBottom: 2 }}>
                    <Text style={kit.strong}>{value ? `${label.trim()}: ` : label.trim()}</Text>
                    {value}
                  </Text>
                );
              })}
            </View>
          ) : null}
        </View>
        <Footer company={ctx.company.name} note={printedLine(ctx)} />
      </Page>
    </Doc>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Service vouchers (one per supplier of a service)
// ---------------------------------------------------------------------------------------------------------------------

export function TransportVoucherDocument({ ctx }: { ctx: DocumentContext }) {
  const t = ctx.transport;
  return (
    <Doc title="Service voucher: driver and vehicle" ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="SERVICE VOUCHER" lines={["Driver and vehicle", `${ctx.reference}/T`]} />
        <View style={kit.body}>
          <Text style={kit.eyebrow}>Service to provide</Text>
          <Text style={kit.h1}>Chauffeured transport</Text>
          <Text style={[{ fontSize: 11, color: MUTED, marginTop: 3, marginBottom: 12 }]}>
            {longDate(ctx.startDate)} to {longDate(ctx.endDate)}
          </Text>
          <View style={[kit.row, { gap: 24 }]}>
            <View style={{ flex: 1 }}>
              <Field label="Driver">{t?.driverName ? `${t.driverName}${t.driverPhone ? ` (${t.driverPhone})` : ""}` : "To be assigned"}</Field>
              <Field label="Vehicle">{[t?.vehicleType, t?.registration, t?.seats ? `${t.seats} seats` : ""].filter(Boolean).join(" · ")}</Field>
              <Field label="Guide on this trip">{t?.guide}</Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Guests to collect">{ctx.lead.name}</Field>
              <Field label="Party">{ctx.party}</Field>
              <Field label="Contact on arrival">{[ctx.lead.phone, ctx.lead.email].filter(Boolean).join(" · ")}</Field>
            </View>
          </View>
          <Field label="Meet on arrival">{[ctx.arrival.flight ? `Flight ${ctx.arrival.flight}` : "", ctx.arrival.time ? `lands ${ctx.arrival.time} on ${longDate(ctx.startDate)}` : "arrival time to be confirmed"].filter(Boolean).join(", ")}</Field>
          <Field label="Take to the airport">{[ctx.departure.flight ? `Flight ${ctx.departure.flight}` : "", ctx.departure.time ? `leaves ${ctx.departure.time} on ${longDate(ctx.endDate)}` : "departure time to be confirmed"].filter(Boolean).join(", ")}</Field>

          <Text style={[kit.h2, { marginTop: 8, marginBottom: 5 }]}>Day by day</Text>
          <View style={[kit.row, { borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 3 }]}>
            <Text style={[kit.label, { width: 70 }]}>Date</Text>
            <Text style={[kit.label, { flex: 1 }]}>Plan</Text>
            <Text style={[kit.label, { width: 50, textAlign: "right" }]}>Km</Text>
          </View>
          {ctx.days.map((d) => (
            <View key={d.date} style={[kit.row, { paddingVertical: 3, borderBottomWidth: 0.5, borderBottomColor: LINE }]} wrap={false}>
              <Text style={{ width: 70 }}>{weekdayDate(d.date)}</Text>
              <Text style={{ flex: 1 }}>{d.title}</Text>
              <Text style={{ width: 50, textAlign: "right" }}>{d.totalKm || ""}</Text>
            </View>
          ))}
          {t ? <Text style={[kit.small, { marginTop: 5 }]}>Total distance planned: {t.totalKm} km.</Text> : null}
          {ctx.requests ? <Field label="Special requests">{ctx.requests}</Field> : null}
          <View style={[kit.rule, { marginTop: 16, paddingTop: 7 }]} wrap={false}>
            <Text style={kit.small}>Questions about this service: {ctx.company.name}{ctx.company.phone ? ` on ${ctx.company.phone}` : ""}. This voucher shows no prices.</Text>
          </View>
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
      </Page>
    </Doc>
  );
}

export function GuideVoucherDocument({ ctx }: { ctx: DocumentContext }) {
  const t = ctx.transport;
  return (
    <Doc title="Service voucher: guide" ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="SERVICE VOUCHER" lines={["Guide", `${ctx.reference}/G`]} />
        <View style={kit.body}>
          <Text style={kit.eyebrow}>Service to provide</Text>
          <Text style={kit.h1}>{t?.guide ?? "Guide"}</Text>
          <Text style={{ fontSize: 11, color: MUTED, marginTop: 3, marginBottom: 12 }}>
            {longDate(ctx.startDate)} to {longDate(ctx.endDate)}
          </Text>
          <View style={[kit.row, { gap: 24 }]}>
            <View style={{ flex: 1 }}>
              <Field label="Lead guest">{ctx.lead.name}</Field>
              <Field label="Party">{ctx.party}</Field>
              <Field label="Contact">{[ctx.lead.phone, ctx.lead.email].filter(Boolean).join(" · ")}</Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Driver and vehicle">{[t?.driverName ? `${t.driverName}${t.driverPhone ? ` (${t.driverPhone})` : ""}` : "To be assigned", t?.vehicleType, t?.registration].filter(Boolean).join(" · ")}</Field>
              <Field label="Meet on arrival">{[ctx.arrival.flight ? `Flight ${ctx.arrival.flight}` : "", ctx.arrival.time ? `lands ${ctx.arrival.time}` : ""].filter(Boolean).join(", ")}</Field>
            </View>
          </View>

          <Text style={[kit.h2, { marginTop: 8, marginBottom: 5 }]}>Day by day</Text>
          {ctx.days.map((d) => (
            <View key={d.date} style={{ marginBottom: 6 }} wrap={false}>
              <Text style={kit.strong}>
                {weekdayDate(d.date)} · Day {d.dayNumber}: {d.title}
              </Text>
              {d.timeline.map((e, i) => (
                <Text key={`${e.time ?? ""}-${i}`} style={kit.small}>
                  {e.time ? `${e.time}  ` : ""}
                  {e.title ?? e.text}
                </Text>
              ))}
            </View>
          ))}
          {ctx.requests ? <Field label="Special requests">{ctx.requests}</Field> : null}
          <View style={[kit.rule, { marginTop: 16, paddingTop: 7 }]} wrap={false}>
            <Text style={kit.small}>Questions about this service: {ctx.company.name}{ctx.company.phone ? ` on ${ctx.company.phone}` : ""}. This voucher shows no prices.</Text>
          </View>
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
      </Page>
    </Doc>
  );
}

export function ActivityVoucherDocument({ ctx, activity }: { ctx: DocumentContext; activity: ActivityInfo }) {
  const t = ctx.transport;
  const kind = activity.kind === "CITY_TOUR" ? "City tour" : activity.kind === "PACKAGE" ? "Combined ticket" : "Visit";
  return (
    <Doc title={`Service voucher: ${activity.name}`} ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="SERVICE VOUCHER" lines={[activity.name, `${ctx.reference}/A${activity.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase()}`]} />
        <View style={kit.body}>
          <Text style={kit.eyebrow}>Service to provide</Text>
          <Text style={kit.h1}>{activity.name}</Text>
          <Text style={{ fontSize: 11, color: MUTED, marginTop: 3, marginBottom: 12 }}>
            {kind} · {activity.location} · {weekdayDate(activity.date)}
            {activity.time ? `, planned for ${activity.time}` : ""}
          </Text>
          <View style={[kit.row, { gap: 24 }]}>
            <View style={{ flex: 1 }}>
              <Field label="Lead guest">{ctx.lead.name}</Field>
              <Field label="Party">{ctx.party}</Field>
              <Field label="Contact">{[ctx.lead.phone, ctx.lead.email].filter(Boolean).join(" · ")}</Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Arriving with">{[t?.driverName ? `${t.driverName}${t.driverPhone ? ` (${t.driverPhone})` : ""}` : "", t?.vehicleType, t?.registration].filter(Boolean).join(" · ") || "Own arrangements"}</Field>
              <Field label="Day of the trip">{`Day ${activity.dayNumber}`}</Field>
            </View>
          </View>
          <Text style={[kit.small, { marginBottom: 6 }]}>
            <Anchor href={activity.mapsLink}>Place on Google Maps</Anchor>
          </Text>
          {activity.tukTuk ? <Field label="Getting around">A Tuk Tuk transfer at the site is part of this visit.</Field> : null}

          {activity.details.length ? (
            <>
              <Text style={[kit.h2, { marginTop: 8, marginBottom: 5 }]}>What the visit includes</Text>
              {activity.details.map((d, i) => (
                <View key={`${d.time ?? ""}-${i}`} style={[kit.row, { marginBottom: 2 }]} wrap={false}>
                  <Text style={{ width: 40 }}>{d.time ?? ""}</Text>
                  <Text style={{ flex: 1 }}>{d.text}</Text>
                </View>
              ))}
            </>
          ) : null}

          <Text style={[kit.h2, { marginTop: 10, marginBottom: 5 }]}>Guests</Text>
          <Text>{ctx.guests.map((g) => `${g.name} (${KIND[g.kind]})`).join(", ")}</Text>
          {ctx.requests ? <Field label="Special requests">{ctx.requests}</Field> : null}

          <View style={[kit.rule, { marginTop: 18, paddingTop: 7 }]} wrap={false}>
            <Text style={kit.small}>
              Booked through {ctx.company.name}{ctx.company.phone ? ` (${ctx.company.phone})` : ""}. Reference {ctx.reference}. This voucher shows no prices.
            </Text>
          </View>
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
      </Page>
    </Doc>
  );
}

/** One document as PDF bytes. */
export async function renderDocument(spec: DocumentSpec, ctx: DocumentContext, version = 1): Promise<Buffer> {
  if (spec.kind === "ITINERARY") return renderToBuffer(<ItineraryDocument ctx={ctx} />);
  if (spec.subject === "transport") return renderToBuffer(<TransportVoucherDocument ctx={ctx} />);
  if (spec.subject === "guide") return renderToBuffer(<GuideVoucherDocument ctx={ctx} />);
  if (spec.subject.startsWith("activity:")) {
    const activity = ctx.activities.find((a) => a.id === spec.subject.slice("activity:".length));
    if (!activity) throw new Error(`No activity for ${spec.subject}`);
    return renderToBuffer(<ActivityVoucherDocument ctx={ctx} activity={activity} />);
  }
  const position = Number(spec.subject.replace("stay:", ""));
  const stay = ctx.stays.find((s) => s.position === position);
  if (!stay) throw new Error(`No stay for ${spec.subject}`);
  return renderToBuffer(<ReservationVoucherDocument ctx={ctx} stay={stay} version={version} />);
}
