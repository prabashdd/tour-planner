import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Tab,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import sharp from "sharp";
import type { DocumentContext, StayInfo } from "./doc-context";

/**
 * The Itinerary as a Word file (ADR 0043), for a Manager who wants to change it by hand before it is shared. Built from the same `DocumentContext` as the PDF,
 * which holds no prices, so a price cannot get into it. The content is the PDF's; the look is plain, editable Word: real headings, tables, tab-aligned times
 * and links, not the PDF's drawn band and route strip. It is made fresh on each request and never stored.
 */

const BRAND = "C41E3A";
const INK = "1B1B1F";
const MUTED = "6B6B76";
const SOFT = "F4F4F6";
const LINE = "E3E3E8";
const LINK = "0563C1";
/** A4 less 2 cm margins, in twips (twentieths of a point): the width of the text. */
const TEXT_WIDTH = 9638;

const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const weekdayDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } as const;
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE } as const;
const RULE = { style: BorderStyle.SINGLE, size: 4, color: LINE } as const;

type RunOptions = { bold?: boolean; italics?: boolean; size?: number; color?: string };
const t = (text: string, o: RunOptions = {}) => new TextRun({ text, bold: o.bold, italics: o.italics, size: o.size ?? 21, color: o.color ?? INK });
const small = (text: string) => t(text, { size: 18, color: MUTED });
const link = (text: string, url: string, size = 18) => new ExternalHyperlink({ link: url, children: [new TextRun({ text, size, color: LINK, underline: {} })] });

function para(children: ParagraphChild[] | string, o: { after?: number; before?: number; keepNext?: boolean; shade?: boolean; indentLeft?: number; hanging?: number; tab?: number; borderLeft?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) {
  return new Paragraph({
    children: typeof children === "string" ? [t(children)] : children,
    spacing: { before: o.before ?? 0, after: o.after ?? 80 },
    keepNext: o.keepNext,
    alignment: o.align,
    shading: o.shade ? { type: ShadingType.CLEAR, color: "auto", fill: SOFT } : undefined,
    indent: o.indentLeft !== undefined ? { left: o.indentLeft, hanging: o.hanging } : undefined,
    tabStops: o.tab ? [{ type: TabStopType.LEFT, position: o.tab }] : undefined,
    border: o.borderLeft ? { left: { style: BorderStyle.SINGLE, size: 24, color: BRAND, space: 8 } } : undefined,
  });
}

const eyebrow = (text: string, keepNext = true) => para([t(text.toUpperCase(), { bold: true, size: 17, color: BRAND })], { after: 40, keepNext });
const h2 = (text: string, o: { before?: number; borderLeft?: boolean } = {}) => para([t(text, { bold: true, size: 30 })], { before: o.before ?? 160, after: 100, keepNext: true, borderLeft: o.borderLeft });
const bullet = (text: string) => para([t("- " + text)], { after: 40, indentLeft: 280, hanging: 280 });

function stayOn(ctx: DocumentContext, date: string): StayInfo | undefined {
  return ctx.stays.find((s) => date >= s.checkIn && date < s.checkOut);
}

function cell(children: Paragraph[], width: number, o: { header?: boolean; bottom?: boolean } = {}) {
  return new TableCell({
    children,
    width: { size: width, type: WidthType.DXA },
    shading: o.header ? { type: ShadingType.CLEAR, color: "auto", fill: SOFT } : undefined,
    margins: { top: 50, bottom: 50, left: 80, right: 80 },
    borders: { ...NO_BORDERS, bottom: o.bottom === false ? NONE : RULE },
  });
}

function table(widths: number[], rows: TableRow[]) {
  return new Table({ width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths, rows, borders: { ...NO_BORDERS, insideHorizontal: NONE, insideVertical: NONE } });
}

/** A picture at its own proportions, at most 210 x 150 pixels. A picture that cannot be read is left out, never a failed file. */
async function picture(data: Buffer, label: string): Promise<ImageRun | null> {
  try {
    const meta = await sharp(data).metadata();
    const w = meta.width ?? 3;
    const h = meta.height ?? 2;
    const scale = Math.min(210 / w, 150 / h, 1);
    return new ImageRun({ type: "jpg", data, transformation: { width: Math.max(Math.round(w * scale), 1), height: Math.max(Math.round(h * scale), 1) }, altText: { title: label, description: label, name: label } });
  } catch {
    return null;
  }
}

async function pictureRow(items: { data: Buffer; label: string }[]): Promise<Table | null> {
  const loaded = (await Promise.all(items.slice(0, 3).map(async (p) => ({ run: await picture(p.data, p.label), label: p.label })))).filter((p): p is { run: ImageRun; label: string } => p.run !== null);
  if (!loaded.length) return null;
  const width = Math.floor(TEXT_WIDTH / 3);
  return table(
    Array(loaded.length).fill(width),
    [new TableRow({ children: loaded.map((p) => cell([para([p.run], { after: 20 }), para([small(p.label)], { after: 0 })], width, { bottom: false })) })],
  );
}

export async function renderItineraryDocx(ctx: DocumentContext): Promise<Buffer> {
  const body: (Paragraph | Table)[] = [];
  const dates = `${longDate(ctx.startDate)} to ${longDate(ctx.endDate)}`;

  // --- the cover: who it is for, when, the route, the flights ---------------------------------------------------------------
  body.push(eyebrow(`Itinerary · ${ctx.reference}`));
  body.push(para([t(ctx.clientName || "Your trip to Sri Lanka", { bold: true, size: 56 })], { after: 60 }));
  body.push(para([t(`${dates}${ctx.nights !== null ? ` · ${ctx.nights} nights` : ""} · ${ctx.party}`, { size: 24, color: MUTED })], { after: 200 }));

  const route = [`Arrival${ctx.arrival.time ? ` (lands ${ctx.arrival.time})` : ""}`, ...ctx.stays.map((s) => `${s.destination} (${s.nights} night${s.nights === 1 ? "" : "s"})`), `Departure${ctx.departure.time ? ` (leaves ${ctx.departure.time})` : ""}`];
  body.push(eyebrow("Your route"));
  body.push(para([t(route.join("  →  "))], { after: 160 }));
  const flight = (f: { flight: string; time: string | null }, verb: string) => [f.flight, f.time ? `${verb} ${f.time}` : ""].filter(Boolean).join(", ");
  if (flight(ctx.arrival, "lands") || flight(ctx.departure, "leaves")) {
    const half = Math.floor(TEXT_WIDTH / 2);
    body.push(
      table([half, half], [
        new TableRow({
          children: [
            cell([para([t("ARRIVAL", { bold: true, size: 16, color: MUTED })], { after: 20 }), para(flight(ctx.arrival, "lands") || "To be confirmed")], half, { bottom: false }),
            cell([para([t("DEPARTURE", { bold: true, size: 16, color: MUTED })], { after: 20 }), para(flight(ctx.departure, "leaves") || "To be confirmed")], half, { bottom: false }),
          ],
        }),
      ]),
    );
  }
  body.push(para([small(`Prepared by ${ctx.company.name}`)], { before: 160, after: 240 }));

  // --- the trip at a glance -------------------------------------------------------------------------------------------------
  body.push(eyebrow("Your trip at a glance"));
  body.push(h2("Where you will be, day by day", { before: 0 }));
  const cols = [700, 1700, 2400, TEXT_WIDTH - 700 - 1700 - 2400];
  const head = (label: string, w: number) => cell([para([t(label.toUpperCase(), { bold: true, size: 16, color: MUTED })], { after: 0 })], w, { header: true });
  body.push(
    table(cols, [
      new TableRow({ tableHeader: true, children: [head("Day", cols[0]!), head("Date", cols[1]!), head("Place", cols[2]!), head("Stay and meals", cols[3]!)] }),
      ...ctx.days.map((d) => {
        const stay = stayOn(ctx, d.date);
        const values = [String(d.dayNumber), weekdayDate(d.date), d.location || stay?.destination || "", stay ? `${stay.property}${d.mealPlanName ? `, ${d.mealPlanName}` : ""}` : "Departure"];
        return new TableRow({ cantSplit: true, children: values.map((v, i) => cell([para(v, { after: 0 })], cols[i]!)) });
      }),
    ]),
  );

  // --- day by day -----------------------------------------------------------------------------------------------------------
  body.push(para([t("Day by day", { bold: true, size: 36 })], { before: 360, after: 120, keepNext: true }));
  if (ctx.written?.intro) body.push(para(ctx.written.intro, { after: 160 }));
  for (const d of ctx.days) {
    const stay = stayOn(ctx, d.date);
    const story = ctx.written?.days.find((x) => x.dayNumber === d.dayNumber);
    body.push(eyebrow(`Day ${d.dayNumber} · ${weekdayDate(d.date)}`));
    body.push(h2(story?.heading || d.title, { before: 0, borderLeft: true }));
    if (story?.summary) body.push(para(story.summary, { after: 100 }));
    for (const e of d.timeline) {
      body.push(para([new TextRun({ children: [e.time ?? "", new Tab(), e.details?.length ? (e.title ?? e.text) : e.text], size: 21, color: INK })], { after: 30, indentLeft: 850, hanging: 850, tab: 850 }));
      for (const x of e.details ?? []) body.push(para([new TextRun({ children: [x.time ?? "", new Tab(), x.text], size: 18, color: MUTED })], { after: 20, indentLeft: 1500, hanging: 650, tab: 1500 }));
    }
    const pics = ctx.pictures.days[d.dayNumber];
    const row = pics?.length ? await pictureRow(pics) : null;
    if (row) body.push(para("", { after: 20 }), row);
    if (d.agentNote) body.push(para([small(`Note: ${d.agentNote}`)], { before: 60 }));
    const facts = [d.mealNote ? `Meals: ${d.mealNote}` : "", ...(d.specials ?? []).map((x) => `Special request: ${x}`), d.vehicle ? `Vehicle: ${d.vehicle}` : "", d.guide ? `Guide: ${d.guide}` : "", d.totalKm ? `Distance: ${d.totalKm} km` : ""].filter(Boolean);
    if (facts.length) body.push(para([small(facts.join("   ·   "))], { before: 80, after: 80, shade: true }));
    if (stay) {
      body.push(para([t("Tonight: " + stay.property, { bold: true }), t(`, ${stay.destination} · ${stay.roomType}`)], { before: 60, after: 20 }));
      const where: ParagraphChild[] = [small(`Check-in ${stay.checkInTime ?? "in the afternoon"} · check-out ${stay.checkOutTime ?? "by noon"} on ${weekdayDate(stay.checkOut)} · `), link("Map", stay.mapsLink)];
      if (stay.website) where.push(small(" · "), link("Hotel website", stay.website));
      body.push(para(where, { after: 200 }));
    } else {
      body.push(para("", { after: 120 }));
    }
  }
  if (ctx.written?.closing) body.push(para(ctx.written.closing, { before: 80, after: 160 }));

  // --- good to know ---------------------------------------------------------------------------------------------------------
  body.push(para([t("Good to know", { bold: true, size: 36 })], { before: 360, after: 120, keepNext: true }));
  body.push(h2("Where you stay", { before: 0 }));
  for (const s of ctx.stays) {
    body.push(para([t(`${s.property}, ${s.destination}`, { bold: true })], { after: 20, keepNext: true }));
    body.push(para([small(`${s.roomType} · ${longDate(s.checkIn)} to ${longDate(s.checkOut)} (${s.nights} night${s.nights === 1 ? "" : "s"})${s.mealPlan ? ` · ${s.mealPlan}` : ""}`)], { after: 20, keepNext: true }));
    if (s.address || s.phone) body.push(para([small([s.address, s.phone].filter(Boolean).join(" · "))], { after: 20, keepNext: true }));
    const links: ParagraphChild[] = [link("Map", s.mapsLink)];
    if (s.website) links.push(small(" · "), link("Hotel website", s.website));
    body.push(para(links, { after: 120 }));
  }
  if (ctx.places.length) {
    body.push(h2("Places you will visit"));
    for (const p of ctx.places) body.push(para([t(`${p.name}, ${p.destination} · `), link("Photos and map", p.mapsLink, 21)], { after: 30 }));
    body.push(para([small("The links open Google Maps, where you can see photos of each place.")], { before: 40, after: 120 }));
  }
  if (ctx.transport) {
    body.push(h2("Your transport"));
    body.push(para([t([ctx.transport.vehicleType, ctx.transport.registration, ctx.transport.driverName ? `driver ${ctx.transport.driverName}` : "", ctx.transport.guide].filter(Boolean).join(" · "))], { after: 60 }));
    const van = ctx.pictures.vehicle ? await picture(ctx.pictures.vehicle.data, ctx.pictures.vehicle.label) : null;
    if (van) body.push(para([van], { after: 120 }));
  }
  const list = (title: string, items: string[], bullets: boolean) => {
    if (!items.length) return;
    body.push(h2(title));
    for (const x of items) body.push(bullets ? bullet(x) : para(x, { after: 40 }));
  };
  list("Your price includes", ctx.includes, true);
  list("Emergency contacts", ctx.docs.emergencyContacts, false);
  list("Important notes", ctx.docs.notes, true);
  list("Tips for your trip", ctx.docs.tips, true);
  body.push(para([small("This is your planned itinerary. Timings are approximate and may change on the day.")], { before: 260, after: 20 }));
  body.push(para([small([ctx.company.name, ctx.company.phone, ctx.company.email].filter(Boolean).join(" · "))], { after: 0 }));

  const doc = new Document({
    creator: ctx.company.name,
    title: `Itinerary ${ctx.reference}`,
    description: `Itinerary for ${ctx.reference}, to be edited`,
    styles: { default: { document: { run: { font: "Calibri", size: 21, color: INK } } } },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [small([ctx.company.name, ctx.company.footer].filter(Boolean).join(" · ") + "   ·   Page "), new TextRun({ children: [PageNumber.CURRENT], size: 18, color: MUTED }), small(" of "), new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, color: MUTED })],
              }),
            ],
          }),
        },
        children: body,
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
