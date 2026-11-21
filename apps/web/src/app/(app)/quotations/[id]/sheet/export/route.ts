import { connection } from "next/server";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { buildCostingWorkbook, getCostingSheet } from "@/modules/quotation/server";
import { isDomainError } from "@/modules/shared";

/** The costing sheet as an Excel workbook with live formulas: for Managers and Head Office, on quotations they may see. */
export async function GET(_request: Request, { params }: RouteContext<"/quotations/[id]/sheet/export">) {
  await connection();
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return new Response("Not found", { status: 404 });
  try {
    const view = await getCostingSheet(actor, id);
    const { buffer } = await buildCostingWorkbook({ reference: view.reference, clientName: view.clientName, tripType: view.plan.tripType, persons: view.persons, children: view.plan.kidAges.length, extraKm: view.extraKm.km, sheet: view.sheet });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${view.reference}-costing-sheet.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (isDomainError(error) && (error.code === "not_found" || error.code === "forbidden")) return new Response("Not found", { status: 404 });
    throw error;
  }
}
