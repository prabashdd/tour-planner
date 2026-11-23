import { Document, Image, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { ActivityInfo, DocumentContext, DocumentSpec, StayInfo } from "./doc-context";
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
// The Reservation Voucher (for the client, the driver and the hotels)
// ---------------------------------------------------------------------------------------------------------------------

export function ReservationVoucherDocument({ ctx }: { ctx: DocumentContext }) {
  return (
    <Doc title="Reservation voucher" ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="RESERVATION VOUCHER" lines={[ctx.reference, `Confirmed ${ctx.confirmedOn}`]} />
        <View style={kit.body}>
          <View style={[kit.row, { gap: 24 }]}>
            <View style={{ flex: 1 }}>
              <Field label="Lead guest">{ctx.lead.name}</Field>
              <Field label="Contact">{[ctx.lead.phone, ctx.lead.email].filter(Boolean).join(" · ")}</Field>
              <Field label="Travel dates">{`${longDate(ctx.startDate)} to ${longDate(ctx.endDate)}${ctx.nights !== null ? ` (${ctx.nights} nights)` : ""}`}</Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Party">{ctx.party}</Field>
              <Field label="Arrival">{[ctx.arrival.flight, ctx.arrival.time ? `lands ${ctx.arrival.time}` : ""].filter(Boolean).join(", ")}</Field>
              <Field label="Departure">{[ctx.departure.flight, ctx.departure.time ? `leaves ${ctx.departure.time}` : ""].filter(Boolean).join(", ")}</Field>
            </View>
          </View>

          <Text style={[kit.h2, { marginTop: 6, marginBottom: 5 }]}>Travellers</Text>
          <Text>{ctx.guests.map((g) => `${g.name} (${KIND[g.kind]})`).join(", ")}</Text>

          <Text style={[kit.h2, { marginTop: 14, marginBottom: 5 }]}>Hotels</Text>
          <View style={[kit.row, { borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 3 }]}>
            <Text style={[kit.label, { flex: 2 }]}>Hotel and room</Text>
            <Text style={[kit.label, { flex: 1.3 }]}>Check-in</Text>
            <Text style={[kit.label, { flex: 1.3 }]}>Check-out</Text>
            <Text style={[kit.label, { flex: 1.2 }]}>Meals</Text>
          </View>
          {ctx.stays.map((s) => (
            <View key={s.position} style={[kit.row, { paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: LINE }]} wrap={false}>
              <View style={{ flex: 2 }}>
                <Text style={kit.strong}>{s.property}</Text>
                <Text style={kit.small}>
                  {s.destination} · {s.roomType}
                  {s.rooms.length > 1 ? ` · ${s.rooms.length} rooms` : ""}
                </Text>
              </View>
              <Text style={{ flex: 1.3 }}>
                {longDate(s.checkIn)}
                {s.checkInTime ? `, ${s.checkInTime}` : ""}
              </Text>
              <Text style={{ flex: 1.3 }}>
                {longDate(s.checkOut)}
                {s.checkOutTime ? `, ${s.checkOutTime}` : ""}
              </Text>
              <Text style={{ flex: 1.2 }}>{s.mealPlan || "As booked"}</Text>
            </View>
          ))}

          {ctx.transport ? (
            <>
              <Text style={[kit.h2, { marginTop: 14, marginBottom: 5 }]}>Transport</Text>
              <Text>
                {[ctx.transport.vehicleType, ctx.transport.registration, ctx.transport.driverName ? `driver ${ctx.transport.driverName}${ctx.transport.driverPhone ? ` (${ctx.transport.driverPhone})` : ""}` : "", ctx.transport.guide].filter(Boolean).join(" · ")}
              </Text>
            </>
          ) : null}

          <Text style={[kit.h2, { marginTop: 14, marginBottom: 5 }]}>Day by day</Text>
          {ctx.days.map((d) => (
            <View key={d.date} style={[kit.row, { marginBottom: 2 }]} wrap={false}>
              <Text style={{ width: 70 }}>{weekdayDate(d.date)}</Text>
              <Text style={{ flex: 1 }}>
                Day {d.dayNumber}: {d.title}
              </Text>
            </View>
          ))}

          {ctx.requests ? (
            <>
              <Text style={[kit.h2, { marginTop: 14, marginBottom: 5 }]}>Special requests</Text>
              <Text>{ctx.requests}</Text>
            </>
          ) : null}
          <View style={[kit.rule, { marginTop: 18, paddingTop: 7 }]} wrap={false}>
            <Text style={kit.small}>Please present this voucher on arrival. It shows no prices; every service on it is booked through {ctx.company.name}.</Text>
          </View>
        </View>
        <Footer company={ctx.company.name} note={ctx.company.footer} />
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

export function StayVoucherDocument({ ctx, stay }: { ctx: DocumentContext; stay: StayInfo }) {
  return (
    <Doc title={`Service voucher: ${stay.property}`} ctx={ctx}>
      <Page size="A4" style={kit.page}>
        <Band title="SERVICE VOUCHER" lines={[stay.property, `${ctx.reference}/H${stay.position + 1}`]} />
        <View style={kit.body}>
          <Text style={kit.eyebrow}>Service to provide</Text>
          <Text style={kit.h1}>Accommodation at {stay.property}</Text>
          <Text style={{ fontSize: 11, color: MUTED, marginTop: 3, marginBottom: 12 }}>
            {stay.destination} · {longDate(stay.checkIn)} to {longDate(stay.checkOut)} ({stay.nights} night{stay.nights === 1 ? "" : "s"})
          </Text>
          <View style={[kit.row, { gap: 24 }]}>
            <View style={{ flex: 1 }}>
              <Field label="Check-in">{`${weekdayDate(stay.checkIn)}${stay.checkInTime ? `, from ${stay.checkInTime}` : ""}`}</Field>
              <Field label="Check-out">{`${weekdayDate(stay.checkOut)}${stay.checkOutTime ? `, by ${stay.checkOutTime}` : ""}`}</Field>
              <Field label="Meal plan">{stay.mealPlan || "As booked"}</Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Lead guest">{ctx.lead.name}</Field>
              <Field label="Contact">{[ctx.lead.phone, ctx.lead.email].filter(Boolean).join(" · ")}</Field>
              <Field label="Arrival">{[ctx.arrival.flight, ctx.arrival.time ? `lands ${ctx.arrival.time}` : ""].filter(Boolean).join(", ")}</Field>
            </View>
          </View>

          <Text style={[kit.h2, { marginTop: 6, marginBottom: 5 }]}>Rooms</Text>
          <Text style={kit.strong}>{stay.roomType}</Text>
          {stay.rooms.map((r) => (
            <Text key={r}>{r}</Text>
          ))}
          {stay.inclusions.length ? <Field label="Hotel inclusions">{stay.inclusions.join(", ")}</Field> : null}
          {stay.dietary.length ? <Field label="Dietary needs">{stay.dietary.join("; ")}</Field> : null}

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
export async function renderDocument(spec: DocumentSpec, ctx: DocumentContext): Promise<Buffer> {
  if (spec.kind === "ITINERARY") return renderToBuffer(<ItineraryDocument ctx={ctx} />);
  if (spec.kind === "RESERVATION_VOUCHER") return renderToBuffer(<ReservationVoucherDocument ctx={ctx} />);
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
  return renderToBuffer(<StayVoucherDocument ctx={ctx} stay={stay} />);
}
