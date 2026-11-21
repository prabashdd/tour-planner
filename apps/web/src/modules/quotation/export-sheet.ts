/**
 * The costing sheet as an Excel workbook (ADR 0007): the same blocks and row labels the Managers know, with live formulas, so a
 * quotation can be checked against, or carried on in, the sheet they are used to. Inputs are plain cells; everything else is a
 * formula. Pure apart from the library: tested by recalculating it in LibreOffice and comparing with the engine.
 */
import ExcelJS from "exceljs";
import { computeSheet, type SheetColumn } from "./engine/sheet-engine";
import type { Sheet, SheetVehicle } from "./sheet";
import { usesFor } from "./sheet";

export type ExportInput = {
  reference: string;
  clientName: string;
  tripType: string;
  persons: number;
  /** How many of the paying guests are children. */
  children?: number;
  /** Distance a Manager added in review: exported as one more programme row, so the kilometres add up as on screen. */
  extraKm?: number;
  sheet: Sheet;
};

const letter = (n: number): string => String.fromCharCode(64 + n);
const INPUT_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF8E1" } };
const HEAD_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC41E3A" } };
const TOTAL_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F3F5" } };
const MONEY = "#,##0.00";
const LKR = "#,##0";

export type ExportedWorkbook = {
  buffer: Buffer;
  /** Where the figures sit, so a test can read them back after the workbook is recalculated. */
  cells: { total: string; sellPp: Record<string, string> };
};

export async function buildCostingWorkbook(input: ExportInput): Promise<ExportedWorkbook> {
  const { sheet } = input;
  const accommodation = input.tripType !== "TRANSPORT_ONLY";
  const transport = input.tripType !== "ACCOMMODATION_ONLY";
  const extraKm = Math.max(0, input.extraKm ?? 0);
  const result = computeSheet(sheet, { persons: input.persons, transport, accommodation, extraKm });

  // The vehicle columns: the options, or one empty column for a trip with no transport.
  const vehicles: SheetVehicle[] = transport
    ? sheet.vehicles
    : [{ id: "none", name: "No transport", vehicleTypeId: null, perKm: 0, pax: 0, count: 1, capacity: null, uses: usesFor(null), guideDays: null, miscLkr: 0, otherMultiplier: 1, overrides: {} }];
  const columns: SheetColumn[] = result.columns;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Serene Travels";
  const ws = wb.addWorksheet("Costing", { views: [{ state: "frozen", xSplit: 1 }] });
  ws.getColumn(1).width = 34;
  for (let c = 2; c <= 14; c++) ws.getColumn(c).width = 16;

  const set = (ref: string, value: ExcelJS.CellValue, opts: { fmt?: string; input?: boolean; bold?: boolean; fill?: ExcelJS.Fill } = {}) => {
    const cell = ws.getCell(ref);
    cell.value = value;
    cell.font = { name: "Arial", size: 10, bold: opts.bold ?? false };
    if (opts.fmt) cell.numFmt = opts.fmt;
    if (opts.input) cell.fill = INPUT_FILL;
    if (opts.fill) cell.fill = opts.fill;
  };
  const head = (row: number, labels: string[]) =>
    labels.forEach((text, i) => {
      const cell = ws.getCell(`${letter(i + 1)}${row}`);
      cell.value = text;
      cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = HEAD_FILL;
      cell.alignment = { horizontal: i === 0 ? "left" : "right", wrapText: true };
    });

  set("A1", `Costing sheet ${input.reference}`, { bold: true });
  set("A2", `${input.clientName || "No client name"} · ${input.persons} paying guest${input.persons === 1 ? "" : "s"} · shaded cells are inputs, the rest are formulas`);

  // ---- Rates and rules
  head(4, ["Rates and rules", "Value"]);
  const rules: [string, number, string][] = [
    ["Exchange rate (LKR per USD)", sheet.usdToLkr, MONEY],
    ["Trip days", sheet.tripDays || sheet.days.length, "0"],
    ["Day rate, big vehicles (LKR per day)", sheet.dayRateLkr, LKR],
    ["Chauffeur guide (LKR per day)", sheet.guideRateLkr, LKR],
    ["Driver bata (LKR per day)", sheet.driverRateLkr, LKR],
    ["Assistant bata (LKR per day)", sheet.assistantRateLkr, LKR],
    ["Transport, other (LKR, times the factor)", sheet.otherTransportLkr, LKR],
    ["Jeep / boat hire (LKR)", sheet.jeepBoatLkr, LKR],
    ["Airport highway (LKR)", sheet.highwayLkr, LKR],
    ["Others per person (USD)", sheet.othersPp, MONEY],
    ["Markup, % of cost per person", sheet.markupPercent, MONEY],
    ["Markup, fixed per person (USD)", sheet.markupFixed, MONEY],
    ["VAT on transport, %", sheet.vatTransportPercent, MONEY],
    ["VAT on markup, %", sheet.vatMarkupPercent, MONEY],
    ["Entrance multiplier", sheet.entranceFactor, "0.00"],
    ["Child: share of the meals, %", sheet.childMealsPercent, MONEY],
    ["Child: share of the entrance fees, %", sheet.childEntrancePercent, MONEY],
  ];
  rules.forEach(([label, value, fmt], i) => {
    set(`A${5 + i}`, label);
    set(`B${5 + i}`, value, { fmt, input: true });
  });
  const R = { rate: "$B$5", days: "$B$6", dayRate: "$B$7", guide: "$B$8", driver: "$B$9", assistant: "$B$10", other: "$B$11", jeep: "$B$12", highway: "$B$13", others: "$B$14", markupPct: "$B$15", markupFixed: "$B$16", vatT: "$B$17", vatM: "$B$18", entFactor: "$B$19", childMeals: "$B$20", childEnt: "$B$21" };

  // ---- Programme and hotels
  const progHead = 23;
  head(progHead, ["Programme and hotels (day)", "Hotel", "KMs", "SGL", "DBL", "TPL", "B", "L", "D", "Guide room (LKR)", "Child (per night)"]);
  const first = progHead + 1;
  const extraRow = extraKm > 0 ? 1 : 0;
  const n = Math.max(sheet.days.length + extraRow, 1);
  const last = progHead + n;
  for (let i = 0; i < n; i++) {
    const isExtra = extraRow === 1 && i === sheet.days.length;
    const d = isExtra ? ({ km: extraKm } as Partial<Sheet["days"][number]>) : sheet.days[i];
    const r = first + i;
    set(`A${r}`, isExtra ? "Extra distance (added in review)" : d?.label || `Day ${i + 1}`, { input: true });
    set(`B${r}`, d?.hotel ?? "", { input: true });
    const nums = [d?.km ?? 0, d?.sgl ?? 0, d?.dbl ?? 0, d?.tpl ?? 0, d?.breakfast ?? 0, d?.lunch ?? 0, d?.dinner ?? 0, d?.guideAccomLkr ?? 0, d?.child ?? 0];
    nums.forEach((v, k) => set(`${letter(3 + k)}${r}`, v, { fmt: k === 0 || k === 7 ? LKR : MONEY, input: true }));
  }
  const T = last + 1; // totals
  set(`A${T}`, "Total", { bold: true, fill: TOTAL_FILL });
  for (let c = 3; c <= 11; c++) set(`${letter(c)}${T}`, { formula: `SUM(${letter(c)}${first}:${letter(c)}${last})` }, { fmt: c === 3 || c === 10 ? LKR : MONEY, bold: true, fill: TOTAL_FILL });
  set(`A${T + 1}`, "Per person (room shared by 1, 2, 3)");
  set(`D${T + 1}`, { formula: `D${T}` }, { fmt: MONEY });
  set(`E${T + 1}`, { formula: `E${T}/2` }, { fmt: MONEY });
  set(`F${T + 1}`, { formula: `F${T}/3` }, { fmt: MONEY });
  set(`A${T + 2}`, "Meals per person (B + L + D)");
  set(`D${T + 2}`, { formula: `G${T}+H${T}+I${T}` }, { fmt: MONEY });
  const hotels = accommodation ? 1 : 0;
  set(`A${T + 3}`, "Total per person, with meals", { bold: true, fill: TOTAL_FILL });
  for (const c of ["D", "E", "F"]) set(`${c}${T + 3}`, { formula: `(${c}${T + 1}+$D$${T + 2})*${hotels}` }, { fmt: MONEY, bold: true, fill: TOTAL_FILL });
  set(`A${T + 4}`, "Single supplement (S/S)");
  set(`D${T + 4}`, { formula: `D${T + 3}-E${T + 3}` }, { fmt: MONEY });
  set(`A${T + 5}`, "Triple reduction (TPL RED)");
  set(`D${T + 5}`, { formula: `E${T + 3}-F${T + 3}` }, { fmt: MONEY });
  set(`A${T + 6}`, "Child: room and share of meals, per child");
  set(`D${T + 6}`, { formula: `(K${T}+$D$${T + 2}*${R.childMeals}/100)*${hotels}` }, { fmt: MONEY, bold: true });
  const km = `$C$${T}`;
  const childRoom = `$D$${T + 6}`;
  const guideRoom = `$J$${T}`;
  const sglPp = `$D$${T + 3}`;
  const dblPp = `$E$${T + 3}`;
  const sglSup = `$D$${T + 4}`;
  const tplRed = `$D$${T + 5}`;

  // ---- Entrance fees
  const entHead = T + 8;
  head(entHead, ["Entrance fees (per person)", "Amount", "In", "Rate (LKR per USD)", "USD"]);
  const entFirst = entHead + 1;
  const lines = sheet.entrance;
  lines.forEach((e, i) => {
    const r = entFirst + i;
    set(`A${r}`, e.label, { input: true });
    set(`B${r}`, e.amount, { fmt: MONEY, input: true });
    set(`C${r}`, e.currency, { input: true });
    set(`D${r}`, e.rate ?? "", { fmt: MONEY, input: true });
    set(`E${r}`, { formula: `IF(C${r}="USD",B${r},B${r}/IF(N(D${r})>0,D${r},${R.rate}))` }, { fmt: MONEY });
  });
  const entLast = entFirst + Math.max(lines.length, 1) - 1;
  const entTotal = entLast + 1;
  set(`A${entTotal}`, "Total per person", { bold: true, fill: TOTAL_FILL });
  set(`E${entTotal}`, { formula: lines.length ? `SUM(E${entFirst}:E${entLast})` : "0" }, { fmt: MONEY, bold: true, fill: TOTAL_FILL });
  set(`A${entTotal + 1}`, "With the multiplier");
  set(`E${entTotal + 1}`, { formula: `E${entTotal}*${R.entFactor}` }, { fmt: MONEY, bold: true });
  set(`A${entTotal + 2}`, "For a child (its share)");
  set(`E${entTotal + 2}`, { formula: `E${entTotal + 1}*${R.childEnt}/100` }, { fmt: MONEY, bold: true });
  const entrance = `$E$${entTotal + 1}`;
  const childEntrance = `$E$${entTotal + 2}`;

  // ---- Transport, one column per vehicle option
  const vHead = entTotal + 4;
  head(vHead, ["Transport (vehicle option)", ...vehicles.map((v) => v.name)]);
  const rows = [
    "perKm", "pax", "count", "fDay", "fGuide", "fDriver", "fAsst", "fGuideAcc", "guideDays",
    "kmCost", "dayRate", "guide", "driver", "assistant", "misc", "other", "perVehicle", "transportCost",
    "guideAccom", "jeep", "highway", "totalLkr", "ppLkr", "ppUsd", "transportPp", "accommodation", "entrance", "others", "costPp",
    "markupFixed", "markupPct", "markupVat", "sellPp", "sglSup", "totalSingle", "tplRed", "totalTriple", "withLeader",
    "childAcc", "childEnt", "childCost", "childMarkupVat", "childSell",
  ] as const;
  type Key = (typeof rows)[number];
  const at = (k: Key) => vHead + 1 + rows.indexOf(k);
  const labels: Record<Key, string> = {
    perKm: "Rate per km (LKR)", pax: "Guests sharing", count: "Vehicles", fDay: "Day rate applies (1 or 0)", fGuide: "Chauffeur guide applies (1 or 0)", fDriver: "Driver bata applies (1 or 0)", fAsst: "Assistant bata applies (1 or 0)", fGuideAcc: "Guide accommodation applies (1 or 0)", guideDays: "Guide days (blank = trip days)",
    kmCost: "Kilometres", dayRate: "Day rate", guide: "Chauffeur guide", driver: "Driver bata", assistant: "Assistant bata", misc: "Miscellaneous (LKR)", other: "Transport (other)", perVehicle: "Total per vehicle", transportCost: "Transport cost (x vehicles)",
    guideAccom: "Guide accommodation", jeep: "Jeep / boat hire", highway: "Airport highway", totalLkr: "Total cost, LKR", ppLkr: "Per person, LKR", ppUsd: "Per person, USD", transportPp: "Transport with VAT",
    accommodation: "Accommodation (double, with meals)", entrance: "Entrance", others: "Others per person", costPp: "Total cost per person", markupFixed: "Markup, fixed", markupPct: "Markup, %", markupVat: "Markup with VAT",
    sellPp: "Selling price per person (twin share)", sglSup: "Single room supplement", totalSingle: "Total single", tplRed: "Triple room reduction", totalTriple: "Total triple", withLeader: "With tour leader",
    childAcc: "Child: accommodation", childEnt: "Child: entrance", childCost: "Child: total cost per person", childMarkupVat: "Child: markup with VAT", childSell: "Child: selling price",
  };
  const strong = new Set<Key>(["perVehicle", "totalLkr", "costPp", "sellPp", "totalSingle", "totalTriple", "withLeader", "childCost", "childSell"]);
  for (const k of rows) set(`A${at(k)}`, labels[k], { bold: strong.has(k) });

  vehicles.forEach((v, i) => {
    const c = letter(2 + i);
    const x = (k: Key) => `${c}${at(k)}`;
    const col = columns[i]!;
    const typed = (k: "kmCost" | "dayRate" | "guide" | "driver" | "assistant" | "other" | "guideAccom" | "jeep" | "highway", formula: string): ExcelJS.CellValue => {
      const key = k === "jeep" ? "jeepBoat" : k;
      const o = v.overrides[key as keyof typeof v.overrides];
      return o === undefined ? { formula } : o;
    };
    const mark = (k: Key, overridden: boolean) => {
      if (overridden) ws.getCell(x(k)).fill = INPUT_FILL;
    };
    const flags = v.uses;
    set(x("perKm"), v.perKm, { fmt: MONEY, input: true });
    set(x("pax"), col.pax, { fmt: "0", input: true });
    set(x("count"), col.count, { fmt: "0", input: true });
    set(x("fDay"), flags.dayRate ? 1 : 0, { fmt: "0", input: true });
    set(x("fGuide"), flags.guide ? 1 : 0, { fmt: "0", input: true });
    set(x("fDriver"), flags.driver ? 1 : 0, { fmt: "0", input: true });
    set(x("fAsst"), flags.assistant ? 1 : 0, { fmt: "0", input: true });
    set(x("fGuideAcc"), flags.guideAccom ? 1 : 0, { fmt: "0", input: true });
    set(x("guideDays"), v.guideDays ?? "", { fmt: "0", input: true });
    set(x("kmCost"), typed("kmCost", `${km}*${x("perKm")}`), { fmt: LKR });
    set(x("dayRate"), typed("dayRate", `${x("fDay")}*${R.dayRate}*${R.days}`), { fmt: LKR });
    set(x("guide"), typed("guide", `${x("fGuide")}*${R.guide}*IF(N(${x("guideDays")})>0,${x("guideDays")},${R.days})`), { fmt: LKR });
    set(x("driver"), typed("driver", `${x("fDriver")}*${R.driver}*${R.days}`), { fmt: LKR });
    set(x("assistant"), typed("assistant", `${x("fAsst")}*${R.assistant}*${R.days}`), { fmt: LKR });
    set(x("misc"), col.misc, { fmt: LKR, input: true });
    set(x("other"), typed("other", `${R.other}*${v.otherMultiplier}`), { fmt: LKR });
    set(x("perVehicle"), { formula: `SUM(${x("kmCost")}:${x("other")})` }, { fmt: LKR, bold: true, fill: TOTAL_FILL });
    set(x("transportCost"), { formula: `${x("perVehicle")}*${x("count")}` }, { fmt: LKR });
    set(x("guideAccom"), typed("guideAccom", `${x("fGuideAcc")}*${guideRoom}`), { fmt: LKR });
    set(x("jeep"), typed("jeep", R.jeep), { fmt: LKR });
    set(x("highway"), typed("highway", R.highway), { fmt: LKR });
    for (const k of ["kmCost", "dayRate", "guide", "driver", "assistant", "other", "guideAccom"] as const) mark(k, col.overridden.includes(k));
    mark("jeep", col.overridden.includes("jeepBoat"));
    mark("highway", col.overridden.includes("highway"));
    set(x("totalLkr"), { formula: `${x("transportCost")}+${x("guideAccom")}+${x("jeep")}+${x("highway")}` }, { fmt: LKR, bold: true, fill: TOTAL_FILL });
    set(x("ppLkr"), { formula: `IF(${x("pax")}>0,${x("totalLkr")}/${x("pax")},0)` }, { fmt: MONEY });
    set(x("ppUsd"), { formula: `${x("ppLkr")}/${R.rate}` }, { fmt: MONEY });
    set(x("transportPp"), { formula: `${x("ppUsd")}*(1+${R.vatT}/100)` }, { fmt: MONEY });
    set(x("accommodation"), { formula: dblPp }, { fmt: MONEY });
    set(x("entrance"), { formula: entrance }, { fmt: MONEY });
    set(x("others"), { formula: R.others }, { fmt: MONEY });
    set(x("costPp"), { formula: `SUM(${x("transportPp")}:${x("others")})` }, { fmt: MONEY, bold: true, fill: TOTAL_FILL });
    set(x("markupFixed"), { formula: R.markupFixed }, { fmt: MONEY });
    set(x("markupPct"), { formula: `${x("costPp")}*${R.markupPct}/100` }, { fmt: MONEY });
    set(x("markupVat"), { formula: `(${x("markupPct")}+${x("markupFixed")})*(1+${R.vatM}/100)` }, { fmt: MONEY });
    set(x("sellPp"), { formula: `${x("costPp")}+${x("markupVat")}` }, { fmt: MONEY, bold: true, fill: TOTAL_FILL });
    set(x("sglSup"), { formula: sglSup }, { fmt: MONEY });
    set(x("totalSingle"), { formula: `${x("sellPp")}+${x("sglSup")}` }, { fmt: MONEY, bold: true });
    set(x("tplRed"), { formula: tplRed }, { fmt: MONEY });
    set(x("totalTriple"), { formula: `${x("sellPp")}-${x("tplRed")}` }, { fmt: MONEY, bold: true });
    set(x("withLeader"), { formula: `${x("sellPp")}+IF(${x("pax")}>0,(${sglPp}+${entrance})/${x("pax")},0)` }, { fmt: MONEY, bold: true });
    set(x("childAcc"), { formula: childRoom }, { fmt: MONEY });
    set(x("childEnt"), { formula: childEntrance }, { fmt: MONEY });
    set(x("childCost"), { formula: `${x("transportPp")}+${x("childAcc")}+${x("childEnt")}+${x("others")}` }, { fmt: MONEY, bold: true, fill: TOTAL_FILL });
    set(x("childMarkupVat"), { formula: `(${x("childCost")}*${R.markupPct}/100+${x("markupFixed")})*(1+${R.vatM}/100)` }, { fmt: MONEY });
    set(x("childSell"), { formula: `${x("childCost")}+${x("childMarkupVat")}` }, { fmt: MONEY, bold: true, fill: TOTAL_FILL });
  });

  // ---- The quotation
  const q = at("childSell") + 2;
  head(q, ["The quotation", "Value"]);
  const selectedIndex = Math.max(0, vehicles.findIndex((v) => v.id === (transport ? sheet.selectedVehicleId : "none")));
  const sc = letter(2 + selectedIndex);
  set(`A${q + 1}`, "Priced on");
  set(`B${q + 1}`, vehicles[selectedIndex]?.name ?? "");
  set(`A${q + 2}`, "Price per person, twin share");
  set(`B${q + 2}`, { formula: `${sc}${at("sellPp")}` }, { fmt: MONEY });
  set(`A${q + 3}`, "Add the tour leader's share (1 or 0)");
  set(`B${q + 3}`, sheet.includeTourLeader ? 1 : 0, { fmt: "0", input: true });
  set(`A${q + 4}`, "Paying guests");
  set(`B${q + 4}`, input.persons, { fmt: "0", input: true });
  set(`A${q + 5}`, "Children among them");
  set(`B${q + 5}`, Math.min(input.children ?? 0, input.persons), { fmt: "0", input: true });
  set(`A${q + 6}`, "Adults in single rooms");
  set(`B${q + 6}`, sheet.singles, { fmt: "0", input: true });
  set(`A${q + 7}`, "Adults sharing a triple room");
  set(`B${q + 7}`, sheet.triples, { fmt: "0", input: true });
  const adults = `(B${q + 4}-B${q + 5})`;
  const leader = `B${q + 3}*ROUND(${sc}${at("withLeader")}-${sc}${at("sellPp")},2)`;
  set(`A${q + 8}`, "Total (USD)", { bold: true, fill: TOTAL_FILL });
  set(`B${q + 8}`, { formula: `(ROUND(B${q + 2},2)+${leader})*${adults}+(ROUND(${sc}${at("childSell")},2)+${leader})*B${q + 5}+MIN(B${q + 6},${adults})*ROUND(${sglSup},2)-MIN(B${q + 7},${adults})*ROUND(${tplRed},2)` }, { fmt: MONEY, bold: true, fill: TOTAL_FILL });
  set(`A${q + 9}`, "The system rounds each price to whole cents; this sheet rounds the price per adult, per child, the leader's share and the supplements.");
  ws.getCell(`A${q + 9}`).font = { name: "Arial", size: 9, italic: true };

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return { buffer, cells: { total: `B${q + 8}`, sellPp: Object.fromEntries(vehicles.map((v, i) => [v.id, `${letter(2 + i)}${at("sellPp")}`])) } };
}
