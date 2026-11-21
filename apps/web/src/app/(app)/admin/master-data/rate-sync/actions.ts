"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { runRateSync } from "@/modules/masterdata/server";
import { text } from "@/lib/form-state";

/** "Check the sheet" (preview, nothing applied) or "Sync now" (apply what passes the checks). Opens the run's page. */
export async function runSyncAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const apply = text(formData, "mode") === "apply";
  const outcome = await runRateSync({ actor: actor.id, trigger: "MANUAL", apply });
  revalidatePath("/admin/master-data/rate-sync");
  if (outcome.skipped) redirect("/admin/master-data/rate-sync");
  redirect(`/admin/master-data/rate-sync/${outcome.runId}`);
}
