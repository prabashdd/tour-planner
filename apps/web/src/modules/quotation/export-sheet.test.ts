import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { computeSheet, sheetLines } from "./engine/sheet-engine";
import { trial } from "./engine/sheet-fixture";
import { buildCostingWorkbook } from "./export-sheet";

const LIBREOFFICE = "C:/Program Files/LibreOffice/program/soffice.exe";

const resultOf = (cell: ExcelJS.Cell): number => {
  const v = cell.value;
  if (v !== null && typeof v === "object" && "result" in v) return Number(v.result);
  return Number(v);
};

describe("the Excel export of the costing sheet", () => {
  it("is a workbook with the inputs as plain cells and the sums as formulas", async () => {
    const { buffer, cells } = await buildCostingWorkbook({ reference: "QT-2027-0001", clientName: "Mr and Mrs Smith", tripType: "ROUND_TOUR", persons: 2, sheet: trial() });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Costing")!;
    expect(ws.getCell("A1").value).toBe("Costing sheet QT-2027-0001");
    expect(ws.getCell("B5").value).toBe(325); // exchange rate, an input
    const total = ws.getCell(cells.total).value as { formula: string };
    expect(total.formula).toContain("ROUND(");
    const sell = ws.getCell(cells.sellPp.car!).value as { formula: string };
    expect(sell.formula).toMatch(/^[A-Z]+\d+\+[A-Z]+\d+$/); // cost per person + markup with VAT
  });

  it("carries a typed-over cell as a plain value", async () => {
    const sheet = trial();
    sheet.vehicles[0]!.overrides = { guide: 4000 };
    const { buffer } = await buildCostingWorkbook({ reference: "QT-2027-0001", clientName: "", tripType: "ROUND_TOUR", persons: 2, sheet });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const guideRow = wb.getWorksheet("Costing")!.getColumn(1).values.findIndex((v) => v === "Chauffeur guide");
    expect(wb.getWorksheet("Costing")!.getCell(`B${guideRow}`).value).toBe(4000);
  });
});

/**
 * The strongest check there is: open the workbook in LibreOffice, let it recalculate every formula, and compare with the engine.
 * Runs where LibreOffice is installed (the developer machine), is skipped elsewhere.
 */
describe.skipIf(!existsSync(LIBREOFFICE))("the exported formulas, recalculated by LibreOffice, agree with the engine", () => {
  const out = path.resolve(process.cwd(), "../../.scratch/export-check");

  async function recalculated(name: string, input: Parameters<typeof buildCostingWorkbook>[0]) {
    mkdirSync(out, { recursive: true });
    const { buffer, cells } = await buildCostingWorkbook(input);
    const file = path.join(out, `${name}.xlsx`);
    writeFileSync(file, buffer);
    mkdirSync(path.join(out, "calc"), { recursive: true });
    execFileSync(LIBREOFFICE, ["--headless", "--convert-to", "xlsx", "--outdir", path.join(out, "calc"), file], { stdio: "ignore", timeout: 120_000 });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(out, "calc", `${name}.xlsx`));
    return { ws: wb.getWorksheet("Costing")!, cells };
  }

  const cases = [
    ["plain", { singles: 0, triples: 0 }, 2, 0],
    ["rooming", { singles: 1, triples: 0 }, 3, 0],
    ["triple and leader", { triples: 2, includeTourLeader: true, markupFixed: 7.5, othersPp: 12 }, 3, 0],
    ["a child", { singles: 1, childMealsPercent: 50, childEntrancePercent: 75 }, 3, 1],
    ["children and leader", { includeTourLeader: true, markupFixed: 5, childMealsPercent: 100, childEntrancePercent: 100 }, 4, 2],
  ] as const;

  it.each(cases)("%s", async (name, overrides, persons, children) => {
    const sheet = trial({ ...overrides });
    [20, 20, 20, 20, 0].forEach((v, i) => void (sheet.days[i]!.child = v));
    const { ws, cells } = await recalculated(name.replace(/\W+/g, "-"), { reference: "QT-2027-0001", clientName: "Test", tripType: "ROUND_TOUR", persons, children, sheet });
    const result = computeSheet(sheet, { persons });
    for (const c of result.columns) expect(resultOf(ws.getCell(cells.sellPp[c.vehicleId]!)), `selling price, ${c.name}`).toBeCloseTo(c.sellPp, 6);
    const engineTotal = sheetLines(result, sheet, { persons, children }).totalCents / 100;
    expect(resultOf(ws.getCell(cells.total))).toBeCloseTo(engineTotal, 1); // within a few cents: Excel rounds per person, the system per line
  }, 180_000);

  it("a Manager's extra distance is one more programme row, so the workbook's kilometres match the screen", async () => {
    const sheet = trial();
    const { ws, cells } = await recalculated("extra-km", { reference: "QT-2027-0001", clientName: "Test", tripType: "ROUND_TOUR", persons: 2, extraKm: 40, sheet });
    const result = computeSheet(sheet, { persons: 2, extraKm: 40 });
    expect(result.totalKm).toBeCloseTo(computeSheet(sheet, { persons: 2 }).totalKm + 40, 6);
    for (const c of result.columns) expect(resultOf(ws.getCell(cells.sellPp[c.vehicleId]!)), `selling price, ${c.name}`).toBeCloseTo(c.sellPp, 6);
  }, 180_000);
});
