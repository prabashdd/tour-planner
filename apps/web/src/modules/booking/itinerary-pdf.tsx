import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ActivityInfo, DocumentContext, StayInfo } from "./doc-context";
import { COVER_HERO } from "./assets/cover-hero";
import { SAMPLE_LOGO } from "./assets/sample-logo";
import { Icon, type IconName } from "./icons";
import { RouteMap } from "./route-map";
import { longDate, weekdayDate } from "./pdf-kit";

/**
 * The client Itinerary in the owner's template (ADR 0082, from docs/sample_documents/Serene_Travels_Itinerary.pdf): a cover, About Sri Lanka, the travel
 * details with the route on a map, each day with its places and entrance fees, where the guests stay, then the notes, the policies and the etiquette.
 * Built only from the document context, so it holds no price (an entrance fee is shown only as "included"). Helvetica and Times, which the PDF tool carries:
 * keep to the characters they have (no arrows or tick marks).
 */

const ROSE = "#C64364";
const ROSE_DARK = "#9D3C56";
const TINT = "#FDF5F7";
const COVER_BG = "#FDF4F5";
const NAVY = "#1E2A44";
const TEAL = "#0F5A4A";
const INK = "#1b1b1f";
const MUTED = "#6b6b76";
const RULE = "#e6d3d8";
const AMBER_BG = "#FFFAEB";
const AMBER = "#B7791F";

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 46, fontFamily: "Helvetica", fontSize: 9.5, color: INK },
  cover: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 46, fontFamily: "Helvetica", backgroundColor: COVER_BG },
  footer: { position: "absolute", bottom: 22, left: 46, right: 46, borderTopWidth: 0.5, borderTopColor: RULE, paddingTop: 6, fontSize: 7.5, color: MUTED, flexDirection: "row", justifyContent: "space-between" },
  h1: { fontFamily: "Helvetica-Bold", fontSize: 13, color: ROSE_DARK, textTransform: "uppercase", marginBottom: 10 },
  h3: { fontFamily: "Helvetica-Bold", fontSize: 10.5, color: TEAL, marginTop: 10, marginBottom: 4 },
  small: { fontSize: 8.5, color: MUTED },
  bar: { backgroundColor: TINT, borderWidth: 0.7, borderColor: RULE, paddingVertical: 5, paddingHorizontal: 8, marginTop: 8, marginBottom: 0 },
  barText: { fontFamily: "Helvetica-Bold", fontSize: 9, color: ROSE_DARK, textTransform: "uppercase", letterSpacing: 0.6 },
  cell: { width: "50%", borderWidth: 0.5, borderColor: RULE, paddingVertical: 6, paddingHorizontal: 8 },
  cellLabel: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 2 },
  cellValue: { fontFamily: "Helvetica-Bold", fontSize: 9.5, color: NAVY },
  th: { backgroundColor: ROSE_DARK, flexDirection: "row", paddingVertical: 5, paddingHorizontal: 8 },
  thText: { color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 8.5 },
  tr: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: RULE },
  note: { backgroundColor: AMBER_BG, borderLeftWidth: 3, borderLeftColor: AMBER, padding: 7, marginTop: 6, fontSize: 8.5, color: "#7a4b0a" },
});

const two = (n: number) => String(n).padStart(2, "0");
const ordinal = (n: number) => `${two(n)}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10 < 4 ? n % 10 : 0]}`;
const parts = (iso: string) => ({ d: Number(iso.slice(8, 10)), m: new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }), y: iso.slice(0, 4) });

/** "06th - 12th January 2027", or both months (and years) when the trip spans them. */
export function tripDates(startIso: string, endIso: string): string {
  const a = parts(startIso);
  const b = parts(endIso);
  if (a.y === b.y && a.m === b.m) return `${ordinal(a.d)} – ${ordinal(b.d)} ${b.m} ${b.y}`;
  if (a.y === b.y) return `${ordinal(a.d)} ${a.m} – ${ordinal(b.d)} ${b.m} ${b.y}`;
  return `${ordinal(a.d)} ${a.m} ${a.y} – ${ordinal(b.d)} ${b.m} ${b.y}`;
}

const nightsAndDays = (ctx: DocumentContext) => (ctx.nights === null ? `${ctx.days.length} days` : `${two(ctx.nights)} Night${ctx.nights === 1 ? "" : "s"} / ${two(ctx.days.length)} Days`);

function stayOn(ctx: DocumentContext, date: string): StayInfo | undefined {
  return ctx.stays.find((x) => date >= x.checkIn && date < x.checkOut);
}

const TITLE = "Sri Lanka Tour Package";

function Foot({ ctx }: { ctx: DocumentContext }) {
  return (
    <View style={s.footer} fixed>
      <Text>
        {ctx.company.name} | {TITLE} ({ctx.reference})
      </Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

function Heading({ n, icon, children }: { n: number; icon?: IconName; children: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderBottomWidth: 0.8, borderBottomColor: ROSE, paddingBottom: 4, marginBottom: 10 }}>
      {icon ? <Icon name={icon} size={13} color={ROSE_DARK} /> : null}
      <Text style={[s.h1, { marginBottom: 0 }]}>
        {n}. {children}
      </Text>
    </View>
  );
}

/** A sub-heading with its small icon. */
function Sub({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 10, marginBottom: 4 }}>
      <Icon name={icon} size={11} color={TEAL} />
      <Text style={[s.h3, { marginTop: 0, marginBottom: 0 }]}>{children}</Text>
    </View>
  );
}

/** A shaded bar across the page with its icon (the template's "Travel details" bars). */
function Bar({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={[s.bar, { flexDirection: "row", alignItems: "center", gap: 6 }]}>
      <Icon name={icon} size={11} color={ROSE_DARK} />
      <Text style={s.barText}>{children}</Text>
    </View>
  );
}

const bullets = (items: readonly string[]) =>
  items.map((x, i) => (
    <Text key={i} style={{ marginBottom: 3 }}>
      {"- "}
      {x}
    </Text>
  ));

function Cell({ label, icon, children }: { label: string; icon?: IconName; children: React.ReactNode }) {
  return (
    <View style={s.cell}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 }}>
        {icon ? <Icon name={icon} size={9} color={MUTED} /> : null}
        <Text style={[s.cellLabel, { marginBottom: 0 }]}>{label}</Text>
      </View>
      <Text style={s.cellValue}>{children}</Text>
    </View>
  );
}

function Cover({ ctx }: { ctx: DocumentContext }) {
  return (
    <Page size="A4" style={s.cover}>
      <View style={{ borderTopWidth: 1.5, borderTopColor: ROSE }} />
      <View style={{ alignItems: "center", marginTop: 14 }}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute */}
        <Image src={SAMPLE_LOGO.src} style={{ width: 138, height: 106 }} />
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9, color: "#3a4256", marginTop: 8 }}>{ctx.company.name}</Text>
        {ctx.company.tagline ? <Text style={{ fontFamily: "Helvetica-Oblique", fontSize: 9.5, color: ROSE_DARK, marginTop: 3 }}>{ctx.company.tagline}</Text> : null}
      </View>
      <View style={{ borderTopWidth: 0.5, borderTopColor: RULE, marginTop: 10, marginHorizontal: 20 }} />
      <View style={{ alignItems: "center", marginTop: 16 }}>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 2.2, color: ROSE_DARK }}>WELCOME TO YOUR NEXT</Text>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 30, color: "#B0405E", marginTop: 2 }}>Adventure</Text>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 2, color: TEAL, marginTop: 4 }}>TRAVEL BEYOND BOUNDARIES</Text>
      </View>
      <View style={{ borderTopWidth: 1.5, borderTopColor: ROSE, marginTop: 16 }} />
      <View style={{ alignItems: "center", marginTop: 12 }}>
        <Text style={{ fontFamily: "Times-Bold", fontSize: 20, color: NAVY, textTransform: "uppercase" }}>{TITLE}</Text>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9, color: "#2b3347", marginTop: 5 }}>
          {nightsAndDays(ctx)}  |  {tripDates(ctx.startDate, ctx.endDate)}  |  Tour Reference: {ctx.reference}
        </Text>
        {ctx.clientName ? <Text style={{ fontSize: 9, color: MUTED, marginTop: 3 }}>Prepared for {ctx.clientName}</Text> : null}
      </View>
      <View style={{ borderTopWidth: 1.5, borderTopColor: ROSE, marginTop: 12 }} />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute */}
      <Image src={COVER_HERO.src} style={{ width: "100%", height: 330, objectFit: "cover" }} />
      <Foot ctx={ctx} />
    </Page>
  );
}

function About({ ctx, n }: { ctx: DocumentContext; n: number }) {
  const rows = ctx.docs.about.map((l) => {
    const i = l.indexOf("|");
    return i < 0 ? ([l.trim(), ""] as const) : ([l.slice(0, i).trim(), l.slice(i + 1).trim()] as const);
  });
  return (
    <Page size="A4" style={s.page}>
      <Heading n={n}>About Sri Lanka</Heading>
      <View style={s.th}>
        <Text style={[s.thText, { width: 110 }]}>Category</Text>
        <Text style={[s.thText, { flex: 1 }]}>Description</Text>
      </View>
      {rows.map(([k, v], i) => (
        <View key={i} style={[s.tr, { backgroundColor: i % 2 ? "#faf6f7" : "#ffffff" }]} wrap={false}>
          <Text style={{ width: 110, fontFamily: "Helvetica-Bold", color: NAVY }}>{k}</Text>
          <Text style={{ flex: 1 }}>{v}</Text>
        </View>
      ))}
      <Foot ctx={ctx} />
    </Page>
  );
}

function TravelDetails({ ctx, n }: { ctx: DocumentContext; n: number }) {
  const meal = [...new Set(ctx.stays.map((x) => x.mealPlan).filter(Boolean))].join(" / ");
  const rooms = ctx.stays.find((x) => x.rooms.length)?.rooms ?? [];
  const transport = ctx.transport ? [ctx.transport.vehicleType ? `Private air-conditioned ${ctx.transport.vehicleType}` : "Private air-conditioned vehicle", "with English-speaking chauffeur driver"].join(" ") : "As arranged";
  const route = ctx.route.length
    ? ctx.route.map((x) => (x.kind === "AIRPORT" ? "Airport" : `${x.name} (${two(x.nights ?? 0)} night${x.nights === 1 ? "" : "s"})`)).join("  >  ")
    : ["Airport", ...ctx.stays.map((x) => `${x.destination} (${two(x.nights)} night${x.nights === 1 ? "" : "s"})`), "Airport"].join("  >  ");
  return (
    <Page size="A4" style={s.page}>
      <Heading n={n}>Travel details</Heading>
      <View style={{ borderWidth: 0.7, borderColor: RULE, padding: 10, flexDirection: "row", justifyContent: "space-between" }}>
        <View>
          <Text style={s.cellLabel}>Tour operator</Text>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 12, color: NAVY }}>{ctx.company.name}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={s.cellLabel}>Tour reference</Text>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 11, color: ROSE_DARK }}>{ctx.reference}</Text>
        </View>
      </View>
      <Bar icon="plane">Travel details</Bar>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <Cell label="Package title" icon="mapPin">{TITLE.toUpperCase()}</Cell>
        <Cell label="Duration and travel dates" icon="calendar">
          {nightsAndDays(ctx)} | {tripDates(ctx.startDate, ctx.endDate)}
        </Cell>
        <Cell label="Tour reference" icon="file">{ctx.reference}</Cell>
        <Cell label="Number of guests" icon="user">{ctx.party}</Cell>
      </View>
      <Bar icon="users">Group information, accommodation and transport</Bar>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <Cell label="Room occupancy" icon="bed">{rooms.length ? rooms.join("; ") : "As arranged"}</Cell>
        <Cell label="Meal plan" icon="coffee">{meal || "As mentioned below"}</Cell>
        <Cell label="Transport" icon="car">{transport}</Cell>
        <Cell label="Arrival and departure" icon="plane">
          {[ctx.arrival.flight ? `${ctx.arrival.flight}${ctx.arrival.time ? ` ${ctx.arrival.time}` : ""}` : "", ctx.departure.flight ? `${ctx.departure.flight}${ctx.departure.time ? ` ${ctx.departure.time}` : ""}` : ""].filter(Boolean).join(" / ") || "To be confirmed"}
        </Cell>
      </View>
      <View style={{ borderWidth: 0.9, borderColor: ROSE, backgroundColor: TINT, padding: 8, marginTop: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 3 }}>
          <Icon name="route" size={11} color={ROSE_DARK} />
          <Text style={s.barText}>Tour route</Text>
        </View>
        <Text>{route}</Text>
      </View>
      {ctx.route.length >= 3 ? (
        <View style={{ alignItems: "center", marginTop: 14 }}>
          <RouteMap route={ctx.route} height={310} />
        </View>
      ) : null}
      <Foot ctx={ctx} />
    </Page>
  );
}

/** Where a day's places are, with what each costs the guest: the entrance fees are in the package, so each says so. */
function FeeTable({ day, acts }: { day: number; acts: ActivityInfo[] }) {
  if (acts.length === 0) return null;
  return (
    <View wrap={false} style={{ marginTop: 8 }}>
      <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9.5, color: TEAL, marginBottom: 4 }}>Day {two(day)} - Entrance fees</Text>
      <View style={s.th}>
        <Text style={[s.thText, { width: 90 }]}>Location</Text>
        <Text style={[s.thText, { flex: 1 }]}>Activity / attraction</Text>
        <Text style={[s.thText, { width: 130 }]}>Entrance fee</Text>
      </View>
      {acts.map((a, i) => (
        <View key={a.id} style={[s.tr, { backgroundColor: i % 2 ? "#faf6f7" : "#ffffff" }]}>
          <Text style={{ width: 90 }}>{a.location}</Text>
          <Text style={{ flex: 1 }}>{a.name}</Text>
          <Text style={{ width: 130 }}>Included in the package</Text>
        </View>
      ))}
    </View>
  );
}

function Days({ ctx, n }: { ctx: DocumentContext; n: number }) {
  return (
    <Page size="A4" style={s.page} wrap>
      <Heading n={n} icon="map">Detailed day-by-day itinerary</Heading>
      {ctx.written?.intro ? <Text style={{ marginBottom: 10 }}>{ctx.written.intro}</Text> : null}
      {ctx.days.map((d) => {
        const stay = stayOn(ctx, d.date);
        const story = ctx.written?.days.find((x) => x.dayNumber === d.dayNumber);
        const acts = ctx.activities.filter((a) => a.dayNumber === d.dayNumber);
        return (
          <View key={d.date} style={{ marginBottom: 16 }}>
            <View wrap={false} style={{ borderWidth: 0.9, borderColor: ROSE, backgroundColor: TINT, padding: 8, marginBottom: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Icon name="calendar" size={10} color={ROSE_DARK} />
                <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 1.1, color: ROSE_DARK }}>
                  DAY {two(d.dayNumber)}  |  {longDate(d.date).toUpperCase()}
                </Text>
              </View>
              <Text style={{ fontFamily: "Times-Bold", fontSize: 14, color: NAVY, marginTop: 2, textTransform: "uppercase" }}>{story?.heading || d.title}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 }}>
                <Icon name={stay ? "moon" : "plane"} size={10} color={TEAL} />
                <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5, color: TEAL }}>{stay ? `Overnight stay: ${stay.destination}` : "End of services"}</Text>
              </View>
            </View>
            {story?.summary ? <Text style={{ marginBottom: 6 }}>{story.summary}</Text> : null}
            <Text style={s.h3}>Your day</Text>
            {d.timeline.map((t, i) => (
              <View key={i} style={{ marginBottom: 3 }}>
                {/* ADR 0076: the client's itinerary has no times on its lines */}
                <Text>
                  {"- "}
                  {t.details?.length ? (t.title ?? t.text) : t.text}
                </Text>
                {t.details?.map((x, j) => (
                  <Text key={j} style={[s.small, { marginLeft: 14 }]}>
                    {"- "}
                    {x.text}
                  </Text>
                ))}
              </View>
            ))}
            {acts.length ? (
              <View>
                <Text style={s.h3}>Places to visit</Text>
                {acts.map((a, i) => (
                  <View key={a.id} style={{ marginBottom: 3 }} wrap={false}>
                    <Text style={{ fontFamily: "Helvetica-Bold" }}>
                      {i + 1}. {a.name}
                      <Text style={{ fontFamily: "Helvetica", color: MUTED }}> {a.location}</Text>
                    </Text>
                    <Link src={a.mapsLink} style={{ fontSize: 8, color: ROSE_DARK, textDecoration: "underline" }}>
                      Photos and map
                    </Link>
                  </View>
                ))}
              </View>
            ) : null}
            {ctx.pictures.days[d.dayNumber]?.length ? (
              <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }} wrap={false}>
                {ctx.pictures.days[d.dayNumber]!.map((p, i) => (
                  <View key={i} style={{ width: 150 }}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute */}
                    <Image src={{ data: p.data, format: "jpg" }} style={{ width: 150, height: 100, objectFit: "cover" }} />
                    <Text style={[s.small, { marginTop: 1 }]}>{p.label}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <FeeTable day={d.dayNumber} acts={acts} />
            {d.agentNote ? <Text style={[s.note, { marginTop: 6 }]}>Note: {d.agentNote}</Text> : null}
            {[d.mealNote ? `Meals: ${d.mealNote}` : "", ...(d.specials ?? []).map((x) => `Special request: ${x}`), d.vehicle ? `Vehicle: ${d.vehicle}` : "", d.guide ? `Guide: ${d.guide}` : ""].filter(Boolean).length ? (
              <Text style={[s.small, { marginTop: 5 }]}>
                {[d.mealNote ? `Meals: ${d.mealNote}` : "", ...(d.specials ?? []).map((x) => `Special request: ${x}`), d.vehicle ? `Vehicle: ${d.vehicle}` : "", d.guide ? `Guide: ${d.guide}` : ""].filter(Boolean).join("  |  ")}
              </Text>
            ) : null}
          </View>
        );
      })}
      {ctx.written?.closing ? <Text style={{ marginTop: 2 }}>{ctx.written.closing}</Text> : null}
      <Foot ctx={ctx} />
    </Page>
  );
}

function GoodToKnow({ ctx, n }: { ctx: DocumentContext; n: number }) {
  return (
    <Page size="A4" style={s.page}>
      <Heading n={n} icon="bed">Where you stay</Heading>
      {ctx.stays.map((x) => (
        <View key={x.position} style={{ borderWidth: 0.5, borderColor: RULE, padding: 8, marginBottom: 6 }} wrap={false}>
          <Text style={{ fontFamily: "Helvetica-Bold", color: NAVY }}>
            {x.property}, {x.destination}
          </Text>
          <Text style={s.small}>
            {x.roomType} | {longDate(x.checkIn)} to {longDate(x.checkOut)} ({x.nights} night{x.nights === 1 ? "" : "s"}){x.mealPlan ? ` | ${x.mealPlan}` : ""}
          </Text>
          {x.address || x.phone ? <Text style={s.small}>{[x.address, x.phone].filter(Boolean).join(" | ")}</Text> : null}
          <Text style={s.small}>
            Check-in {x.checkInTime ?? "in the afternoon"}, check-out {x.checkOutTime ?? "by noon"} on {weekdayDate(x.checkOut)} |{" "}
            <Link src={x.mapsLink} style={{ color: ROSE_DARK, textDecoration: "underline" }}>
              Map
            </Link>
            {x.website ? (
              <Text>
                {" | "}
                <Link src={x.website} style={{ color: ROSE_DARK, textDecoration: "underline" }}>
                  Hotel website
                </Link>
              </Text>
            ) : null}
          </Text>
        </View>
      ))}
      {ctx.transport ? (
        <View style={{ marginTop: 8 }} wrap={false}>
          <Sub icon="car">Your transport</Sub>
          <Text>{[ctx.transport.vehicleType, ctx.transport.registration, ctx.transport.driverName ? `driver ${ctx.transport.driverName}` : "", ctx.transport.guide].filter(Boolean).join(" | ")}</Text>
          {ctx.pictures.vehicle ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute
            <Image src={{ data: ctx.pictures.vehicle.data, format: "jpg" }} style={{ width: 180, height: 120, objectFit: "cover", marginTop: 5 }} />
          ) : null}
        </View>
      ) : null}
      {ctx.includes.length ? (
        <View style={{ marginTop: 8 }} wrap={false}>
          <Sub icon="check">Your price includes</Sub>
          {bullets(ctx.includes)}
        </View>
      ) : null}
      {ctx.docs.emergencyContacts.length ? (
        <View style={{ marginTop: 8 }} wrap={false}>
          <Text style={s.h3}>Emergency contacts</Text>
          {ctx.docs.emergencyContacts.map((x) => (
            <Text key={x} style={{ marginBottom: 2 }}>
              {x}
            </Text>
          ))}
        </View>
      ) : null}
      <Foot ctx={ctx} />
    </Page>
  );
}

function Notes({ ctx, n }: { ctx: DocumentContext; n: number }) {
  return (
    <Page size="A4" style={s.page}>
      <Heading n={n} icon="info">Important notes</Heading>
      {ctx.docs.notes.map((x, i) => (
        <Text key={i} style={{ marginBottom: 4 }}>
          {i + 1}. {x}
        </Text>
      ))}
      {ctx.docs.tips.length ? (
        <View style={{ marginTop: 10 }}>
          <Text style={s.h3}>Tips for your trip</Text>
          {bullets(ctx.docs.tips)}
        </View>
      ) : null}
      <Text style={[s.small, { marginTop: 14 }]}>This is your planned itinerary. Timings are approximate and may change on the day.</Text>
      <Foot ctx={ctx} />
    </Page>
  );
}

function Policies({ ctx, n }: { ctx: DocumentContext; n: number }) {
  return (
    <Page size="A4" style={s.page}>
      <Heading n={n} icon="shield">Cancellation and payment policies</Heading>
      {ctx.docs.cancellation.length ? (
        <View wrap={false}>
          <Sub icon="circleX">Cancellation policy</Sub>
          {bullets(ctx.docs.cancellation)}
        </View>
      ) : null}
      {ctx.docs.payment.length ? (
        <View wrap={false}>
          <Sub icon="creditCard">Payment policy</Sub>
          {bullets(ctx.docs.payment)}
        </View>
      ) : null}
      {ctx.docs.paymentModes.length ? (
        <View wrap={false}>
          <Sub icon="check">Payment modes</Sub>
          {bullets(ctx.docs.paymentModes)}
        </View>
      ) : null}
      <Foot ctx={ctx} />
    </Page>
  );
}

function Etiquette({ ctx, n }: { ctx: DocumentContext; n: number }) {
  const column = (title: string, icon: IconName, color: string, items: string[]) => (
    <View style={{ flex: 1 }}>
      <View style={[s.th, { backgroundColor: color, alignItems: "center", gap: 5 }]}>
        <Text style={s.thText}>{title}</Text>
        <Icon name={icon} size={9} color="#ffffff" width={2.4} />
      </View>
      {items.map((x, i) => (
        <Text key={i} style={{ marginTop: 5, paddingHorizontal: 4 }}>
          {i + 1}. {x}
        </Text>
      ))}
    </View>
  );
  return (
    <Page size="A4" style={s.page}>
      <Heading n={n} icon="bookOpen">Travel etiquette in Sri Lanka - do&apos;s and don&apos;ts</Heading>
      <View style={{ flexDirection: "row", gap: 14 }}>
        {ctx.docs.dos.length ? column("Do's", "check", TEAL, ctx.docs.dos) : null}
        {ctx.docs.donts.length ? column("Don'ts", "x", ROSE_DARK, ctx.docs.donts) : null}
      </View>
      <View style={{ marginTop: 18, borderTopWidth: 0.5, borderTopColor: RULE, paddingTop: 8 }}>
        <Text style={s.small}>
          {ctx.company.name}
          {ctx.company.phone ? ` | ${ctx.company.phone}` : ""}
          {ctx.company.email ? ` | ${ctx.company.email}` : ""}
        </Text>
      </View>
      <Foot ctx={ctx} />
    </Page>
  );
}

export function ItineraryDocument({ ctx }: { ctx: DocumentContext }) {
  let n = 0;
  const next = () => ++n;
  const hasPolicies = ctx.docs.payment.length + ctx.docs.cancellation.length + ctx.docs.paymentModes.length > 0;
  return (
    <Document title={`Itinerary ${ctx.reference}`} author={ctx.company.name} subject={`Itinerary for ${ctx.reference}`}>
      <Cover ctx={ctx} />
      {ctx.docs.about.length ? <About ctx={ctx} n={next()} /> : null}
      <TravelDetails ctx={ctx} n={next()} />
      <Days ctx={ctx} n={next()} />
      <GoodToKnow ctx={ctx} n={next()} />
      {ctx.docs.notes.length ? <Notes ctx={ctx} n={next()} /> : null}
      {hasPolicies ? <Policies ctx={ctx} n={next()} /> : null}
      {ctx.docs.dos.length + ctx.docs.donts.length > 0 ? <Etiquette ctx={ctx} n={next()} /> : null}
    </Document>
  );
}
