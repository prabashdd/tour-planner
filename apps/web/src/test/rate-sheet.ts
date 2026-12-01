/** Test helper: a rate-sheet workbook as the sync receives it from Google (the text each cell displays), and rows built from its real header texts. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { RawTabs } from "@/modules/masterdata/server";

/** The shipped template, so a test fails when a header the sync reads is renamed in the workbook (or the reverse). */
export const TEMPLATE_V2 = path.join(process.cwd(), "public", "Rate-Sheet-v2.xlsx");

const two = (n: number) => String(n).padStart(2, "0");

function text(cell: ExcelJS.Cell): string {
  let v = cell.value;
  if (v !== null && typeof v === "object" && !(v instanceof Date) && "result" in v) v = (v as { result?: ExcelJS.CellValue }).result ?? null; // a formula: what it shows
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return `${v.getUTCFullYear()}-${two(v.getUTCMonth() + 1)}-${two(v.getUTCDate())}`;
  if (typeof v === "number") return /0\.00/.test(cell.numFmt ?? "") ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
  if (typeof v === "object") return "richText" in v ? v.richText.map((r) => r.text).join("") : String((v as { text?: string }).text ?? "");
  return String(v);
}

/** Every tab as rows of text, trailing empty cells trimmed, like Google's batchGet with FORMATTED_VALUE. */
export async function readWorkbookTabs(file: string): Promise<RawTabs> {
  // exceljs cannot resolve the cell notes (comments) that openpyxl writes, and notes carry no values: leave their relationships out before reading
  const zip = await JSZip.loadAsync(await readFile(file));
  for (const name of Object.keys(zip.files).filter((n) => /^xl\/worksheets\/_rels\/.+\.rels$/.test(n))) {
    const xml = await zip.file(name)!.async("string");
    zip.file(name, xml.replace(/<Relationship\b[^>]*(?:relationships\/comments|relationships\/vmlDrawing)[^>]*\/>/g, ""));
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await zip.generateAsync({ type: "nodebuffer" })) as unknown as ArrayBuffer);
  const tabs: RawTabs = {};
  for (const ws of wb.worksheets) {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cells: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) cells.push(text(row.getCell(c)));
      while (cells.length && cells[cells.length - 1] === "") cells.pop();
      rows[n - 1] = cells;
    });
    for (let i = 0; i < rows.length; i++) rows[i] ??= [];
    tabs[ws.name] = rows;
  }
  return tabs;
}

/**
 * Rows of one tab keyed by header text: `{ Hotel: "Hill Hotel", "BB Double": "200" }` becomes a row in the tab's own column order. The template's grey example
 * row is kept as row 2, as in the real sheet, so the first row given here is row 3.
 */
export function rowsFor(template: RawTabs, tab: string, rows: Record<string, string>[]): string[][] {
  const header = template[tab]![0]!;
  return [
    header,
    template[tab]![1] ?? [],
    ...rows.map((r) => {
      for (const k of Object.keys(r)) if (!header.some((h) => h.trim() === k)) throw new Error(`The template's ${tab} tab has no column "${k}"`);
      return header.map((h) => r[h.trim()] ?? "");
    }),
  ];
}
