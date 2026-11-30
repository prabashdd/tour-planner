"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { setAgentCompanyMarkup } from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { str } from "@/lib/form-data";

const BASE = "/admin/master-data/agent-markup";

/** ADR 0073: set the markup of one Agent company, or (a blank field, or "Use the default") clear it. A Manager or Head Office does this; Agents never see it. */
export async function saveAgentMarkupAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const raw = str(formData, "markupPercent").replace(/%/g, "").trim();
  const clear = formData.get("clear") !== null || raw === "";
  let percent: number | null = null;
  if (!clear) {
    percent = Number(raw);
    if (!Number.isFinite(percent)) redirect(`${BASE}?error=${encodeURIComponent("Enter the markup as a number, such as 12.5")}`);
  }
  try {
    await setAgentCompanyMarkup(actor.id, str(formData, "companyId"), percent);
  } catch (error) {
    if (isDomainError(error)) redirect(`${BASE}?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}
