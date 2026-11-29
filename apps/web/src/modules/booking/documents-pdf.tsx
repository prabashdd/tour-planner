import { Document, Image, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import { lines, orderReference, type ActivityInfo, type DocumentContext, type DocumentSpec, type StayInfo } from "./doc-context";
import { Anchor, Band, BRAND, Field, Footer, INK, kit, LINE, longDate, MUTED, SOFT, weekdayDate } from "./pdf-kit";

const KIND = { ADULT: "adult", KID: "child", INFANT: "infant" } as const;

function stayOn(ctx: DocumentContext, date: string): StayInfo | undefined {
  return ctx.stays.find((s) => date >= s.checkIn && date < s.checkOut);
}

function Doc({ title, ctx, children }: { title: string; ctx: DocumentContext; children: React.ReactNode }) {
  return (
    <Document title={`${title} ${ctx.reference}`} author={ctx.company.name} subject={`${title} for ${ctx.reference}`}>
      {children}
    </Document>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The Itinerary (for the client)
// ---------------------------------------------------------------------------------------------------------------------

function RouteStrip({ ctx }: { ctx: DocumentContext }) {
  const stops = [{ label: "Arrival", sub: ctx.arrival.time ? `lands ${ctx.arrival.time}` : "" }, ...ctx.stays.map((s) => ({ label: s.destination, sub: `${s.nights} night${s.nights === 1 ? "" : "s"}` })), { label: "Departure", sub: ctx.departure.time ? `leaves ${ctx.departure.time}` : "" }];
  return (
    <View style={{ marginTop: 6, marginBottom: 6 }}>
      <View style={{ position: "absolute", left: 28, right: 28, top: 6, borderTopWidth: 2, borderTopColor: BRAND }} />
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {stops.map((s, i) => (
          <View key={`${s.label}-${i}`} style={{ alignItems: "center", width: 80 }}>
            <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: i === 0 || i === stops.length - 1 ? "#ffffff" : BRAND, borderWidth: 2, borderColor: BRAND }} />
            <Text style={{ marginTop: 4, fontFamily: "Helvetica-Bold", textAlign: "center" }}>{s.label}</Text>
            {s.sub ? <Text style={[kit.small, { textAlign: "center" }]}>{s.sub}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

export function ItineraryDocument({ ctx }: { ctx: DocumentContext }) {
  const dates = `${longDate(ctx.startDate)} to ${longDate(ctx.endDate)}`;
  return (
    <Doc title="Itinerary" ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="ITINERARY" lines={[ctx.reference]} />
        <View style={{ paddingHorizontal: 36, paddingTop: 70 }}>
          <Text style={kit.eyebrow}>Your itinerary</Text>
          <Text style={{ fontSize: 30, fontFamily: "Helvetica-Bold", lineHeight: 1.15 }}>{ctx.clientName || "Your trip to Sri Lanka"}</Text>
          <Text style={{ fontSize: 13, color: MUTED, marginTop: 6 }}>
            {dates}
            {ctx.nights !== null ? ` · ${ctx.nights} nights` : ""} · {ctx.party}
          </Text>
          <View style={{ marginTop: 40, backgroundColor: SOFT, padding: 20 }}>
            <Text style={kit.label}>Your route</Text>
            <RouteStrip ctx={ctx} />
          </View>
          <View style={[kit.row, { marginTop: 24, gap: 24 }]}>
            <Field label="Arrival" width={150}>
              {[ctx.arrival.flight, ctx.arrival.time ? `lands ${ctx.arrival.time}` : ""].filter(Boolean).join(", ")}
            </Field>
            <Field label="Departure" width={150}>
              {[ctx.departure.flight, ctx.departure.time ? `leaves ${ctx.departure.time}` : ""].filter(Boolean).join(", ")}
            </Field>
          </View>
          <Text style={[kit.small, { marginTop: 30 }]}>Prepared by {ctx.company.name}</Text>
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
      </Page>

      <Page size="A4" style={kit.page}>
        <Band title="ITINERARY" lines={[ctx.reference]} />
        <View style={kit.body}>
          <Text style={kit.eyebrow}>Your trip at a glance</Text>
          <Text style={kit.h2}>Where you will be, day by day</Text>
          <View style={[kit.row, { borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 3, marginTop: 12 }]}>
            <Text style={[kit.label, { width: 30 }]}>Day</Text>
            <Text style={[kit.label, { width: 80 }]}>Date</Text>
            <Text style={[kit.label, { width: 110 }]}>Place</Text>
            <Text style={[kit.label, { flex: 1 }]}>Stay and meals</Text>
          </View>
          {ctx.days.map((d) => {
            const stay = stayOn(ctx, d.date);
            return (
              <View key={d.date} style={[kit.row, { paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: LINE }]} wrap={false}>
                <Text style={{ width: 30 }}>{d.dayNumber}</Text>
                <Text style={{ width: 80 }}>{weekdayDate(d.date)}</Text>
                <Text style={{ width: 110 }}>{d.location || stay?.destination || ""}</Text>
                <Text style={{ flex: 1 }}>{stay ? `${stay.property}${d.mealPlanName ? `, ${d.mealPlanName}` : ""}` : "Departure"}</Text>
              </View>
            );
          })}
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
      </Page>

      <Page size="A4" style={kit.page} wrap>
        <Band title="ITINERARY" lines={[ctx.reference]} />
        <View style={kit.body}>
          {ctx.written?.intro ? <Text style={{ marginBottom: 10 }}>{ctx.written.intro}</Text> : null}
          <Text style={kit.eyebrow}>Day by day</Text>
          {ctx.days.map((d) => {
            const stay = stayOn(ctx, d.date);
            const story = ctx.written?.days.find((x) => x.dayNumber === d.dayNumber);
            return (
              <View key={d.date} style={{ marginBottom: 14 }} wrap={false}>
                <View style={{ borderLeftWidth: 4, borderLeftColor: BRAND, paddingLeft: 9, marginBottom: 6 }}>
                  <Text style={[kit.eyebrow, { marginBottom: 1 }]}>
                    Day {d.dayNumber} · {weekdayDate(d.date)}
                  </Text>
                  <Text style={kit.h2}>{story?.heading || d.title}</Text>
                </View>
                {story?.summary ? <Text style={{ marginBottom: 5 }}>{story.summary}</Text> : null}
                {d.timeline.map((t, i) => (
                  <View key={i} style={{ marginBottom: 3 }}>
                    <View style={kit.row}>
                      <Text style={[kit.strong, { width: 38 }]}>{t.time ?? ""}</Text>
                      <Text style={{ flex: 1 }}>{t.details?.length ? (t.title ?? t.text) : t.text}</Text>
                    </View>
                    {t.details?.map((x, j) => (
                      <View key={j} style={[kit.row, { marginTop: 2, marginLeft: 38, paddingLeft: 8, borderLeftWidth: 1, borderLeftColor: BRAND }]}>
                        <Text style={[kit.small, { width: 32 }]}>{x.time ?? ""}</Text>
                        <Text style={[kit.small, { flex: 1 }]}>{x.text}</Text>
                      </View>
                    ))}
                  </View>
                ))}
                {ctx.pictures.days[d.dayNumber]?.length ? (
                  <View style={{ flexDirection: "row", gap: 6, marginTop: 5 }}>
                    {ctx.pictures.days[d.dayNumber]!.map((p, i) => (
                      <View key={i} style={{ width: 150 }}>
                        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute */}
                        <Image src={{ data: p.data, format: "jpg" }} style={{ width: 150, height: 100, objectFit: "cover" }} />
                        <Text style={[kit.small, { marginTop: 1 }]}>{p.label}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {d.agentNote ? <Text style={[kit.small, { marginTop: 3 }]}>Note: {d.agentNote}</Text> : null}
                <View style={[kit.row, { backgroundColor: SOFT, padding: 6, marginTop: 5, gap: 14, flexWrap: "wrap" }]}>
                  {d.mealNote ? <Text style={kit.small}>Meals: {d.mealNote}</Text> : null}
                  {(d.specials ?? []).map((x) => (
                    <Text key={x} style={kit.small}>Special request: {x}</Text>
                  ))}
                  {d.vehicle ? <Text style={kit.small}>Vehicle: {d.vehicle}</Text> : null}
                  {d.guide ? <Text style={kit.small}>Guide: {d.guide}</Text> : null}
                  {d.totalKm ? <Text style={kit.small}>Distance: {d.totalKm} km</Text> : null}
                </View>
                {stay ? (
                  <View style={[kit.card, { marginTop: 5 }]}>
                    <Text>
                      <Text style={kit.strong}>Tonight: {stay.property}</Text>, {stay.destination} · {stay.roomType}
                    </Text>
                    <Text style={kit.small}>
                      Check-in {stay.checkInTime ?? "in the afternoon"} · check-out {stay.checkOutTime ?? "by noon"} on {weekdayDate(stay.checkOut)} · <Anchor href={stay.mapsLink}>Map</Anchor>
                      {stay.website ? (
                        <Text>
                          {" · "}
                          <Anchor href={stay.website}>Hotel website</Anchor>
                        </Text>
                      ) : null}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
          {ctx.written?.closing ? <Text style={{ marginTop: 4 }}>{ctx.written.closing}</Text> : null}
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
      </Page>

      <Page size="A4" style={kit.page}>
        <Band title="ITINERARY" lines={[ctx.reference]} />
        <View style={kit.body}>
          <Text style={kit.eyebrow}>Good to know</Text>
          <Text style={[kit.h2, { marginBottom: 8 }]}>Where you stay</Text>
          {ctx.stays.map((s) => (
            <View key={s.position} style={[kit.card, { marginBottom: 6 }]} wrap={false}>
              <Text style={kit.strong}>
                {s.property}, {s.destination}
              </Text>
              <Text style={kit.small}>
                {s.roomType} · {longDate(s.checkIn)} to {longDate(s.checkOut)} ({s.nights} night{s.nights === 1 ? "" : "s"}){s.mealPlan ? ` · ${s.mealPlan}` : ""}
              </Text>
              {s.address || s.phone ? <Text style={kit.small}>{[s.address, s.phone].filter(Boolean).join(" · ")}</Text> : null}
              <Text style={kit.small}>
                <Anchor href={s.mapsLink}>Map</Anchor>
                {s.website ? (
                  <Text>
                    {" · "}
                    <Anchor href={s.website}>Hotel website</Anchor>
                  </Text>
                ) : null}
              </Text>
            </View>
          ))}
          {ctx.places.length ? (
            <View style={{ marginTop: 10 }} wrap={false}>
              <Text style={[kit.h2, { marginBottom: 6 }]}>Places you will visit</Text>
              {ctx.places.map((p) => (
                <Text key={p.name} style={{ marginBottom: 2 }}>
                  {p.name}, {p.destination} · <Anchor href={p.mapsLink}>Photos and map</Anchor>
                </Text>
              ))}
              <Text style={[kit.small, { marginTop: 3 }]}>The links open Google Maps, where you can see photos of each place.</Text>
            </View>
          ) : null}
          {ctx.transport ? (
            <View style={{ marginTop: 10 }} wrap={false}>
              <Text style={[kit.h2, { marginBottom: 6 }]}>Your transport</Text>
              <Text>
                {[ctx.transport.vehicleType, ctx.transport.registration, ctx.transport.driverName ? `driver ${ctx.transport.driverName}` : "", ctx.transport.guide].filter(Boolean).join(" · ")}
              </Text>
              {ctx.pictures.vehicle ? (
                // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute
                <Image src={{ data: ctx.pictures.vehicle.data, format: "jpg" }} style={{ width: 180, height: 120, objectFit: "cover", marginTop: 5 }} />
              ) : null}
            </View>
          ) : null}
          {ctx.includes.length ? (
            <View style={{ marginTop: 10 }} wrap={false}>
              <Text style={[kit.h2, { marginBottom: 6 }]}>Your price includes</Text>
              {ctx.includes.map((x) => (
                <Text key={x} style={{ marginBottom: 2 }}>
                  {"- "}
                  {x}
                </Text>
              ))}
            </View>
          ) : null}
          {ctx.docs.emergencyContacts.length ? (
            <View style={{ marginTop: 10 }} wrap={false}>
              <Text style={[kit.h2, { marginBottom: 6 }]}>Emergency contacts</Text>
              {ctx.docs.emergencyContacts.map((x) => (
                <Text key={x} style={{ marginBottom: 2 }}>
                  {x}
                </Text>
              ))}
            </View>
          ) : null}
          {ctx.docs.notes.length ? (
            <View style={{ marginTop: 10 }}>
              <Text style={[kit.h2, { marginBottom: 6 }]}>Important notes</Text>
              {ctx.docs.notes.map((x, i) => (
                <Text key={i} style={{ marginBottom: 2 }}>
                  {"- "}
                  {x}
                </Text>
              ))}
            </View>
          ) : null}
          {ctx.docs.tips.length ? (
            <View style={{ marginTop: 10 }}>
              <Text style={[kit.h2, { marginBottom: 6 }]}>Tips for your trip</Text>
              {ctx.docs.tips.map((x, i) => (
                <Text key={i} style={{ marginBottom: 2 }}>
                  {"- "}
                  {x}
                </Text>
              ))}
            </View>
          ) : null}
          <View style={[kit.rule, { marginTop: 18, paddingTop: 8 }]} wrap={false}>
            <Text style={kit.small}>This is your planned itinerary. Timings are approximate and may change on the day.</Text>
            <Text style={kit.small}>
              {ctx.company.name}
              {ctx.company.phone ? ` · ${ctx.company.phone}` : ""}
              {ctx.company.email ? ` · ${ctx.company.email}` : ""}
            </Text>
          </View>
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
      </Page>
    </Doc>
  );
}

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
  const remarks = [...(c ? lines(c.remarks) : []), ...(ctx.requests ? [ctx.requests] : []), ...(stay.dietary.length ? [`Dietary needs: ${stay.dietary.join("; ")}`] : []), ...(stay.inclusions.length ? [`Hotel inclusions: ${stay.inclusions.join(", ")}`] : [])];
  const contact = [ctx.company.phone ? `Tel ${ctx.company.phone}` : "", ctx.company.fax ? `Fax ${ctx.company.fax}` : "", ctx.company.email, ctx.company.website].filter(Boolean).join("  ·  ");
  return (
    <Doc title={`Reservation voucher: ${stay.property}`} ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="RESERVATION VOUCHER" lines={[reference, ...(version > 1 ? [`Version ${version}`] : []), `Confirmed ${ctx.confirmedOn}`]} />
        <View style={kit.body}>
          <View style={{ marginBottom: 12 }}>
            <Text style={kit.strong}>{ctx.company.name}</Text>
            {ctx.company.address ? <Text style={kit.small}>{ctx.company.address}</Text> : null}
            {contact ? <Text style={kit.small}>{contact}</Text> : null}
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
              <Field label="Check-in">{`${weekdayDate(stay.checkIn)}${stay.checkInTime ? `, from ${stay.checkInTime}` : ""}`}</Field>
              <Field label="Check-out">{`${weekdayDate(stay.checkOut)}${stay.checkOutTime ? `, by ${stay.checkOutTime}` : ""}`}</Field>
            </View>
          </View>
          <Field label="Contact">{[ctx.lead.phone, ctx.lead.email].filter(Boolean).join(" · ")}</Field>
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
