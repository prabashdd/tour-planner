"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { isRateFamily, RATE_FAMILY_INFO, rateCurrency, setRate, type FeeClass } from "@/modules/masterdata/server";
import { DomainError } from "@/modules/shared";
import { optionalText, text, toFormState, type FormState } from "@/lib/form-state";

const FEE_CLASSES = ["LOCAL", "SAARC", "FOREIGN"] as const;

/** Set a new value for one rate: the current one ends the day before the start date and the new one begins (nothing is overwritten). */
export async function setRateAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    const family = text(formData, "family");
    if (!isRateFamily(family)) throw new DomainError("invalid_family", "Unknown rate family.");
    const info = RATE_FAMILY_INFO[family];
    const subjectText = optionalText(formData, "subjectId");
    const subjectId = subjectText ? Number(subjectText) : null;
    if (info.subject !== "none" && family !== "GUIDE_ACCOMMODATION" && !subjectId) {
      throw new DomainError("subject_required", "Choose what the rate is for.", { subjectId: "Choose one." });
    }
    const seasonText = optionalText(formData, "seasonId");
    const feeClass = optionalText(formData, "feeClass");
    if (feeClass && !(FEE_CLASSES as readonly string[]).includes(feeClass)) throw new DomainError("invalid_fee_class", "Unknown nationality class.", { feeClass: "Unknown class." });
    const kind = optionalText(formData, "kind") ?? null;
    if (info.kinds && !kind) throw new DomainError("kind_required", "Choose the kind of fee.", { kind: "Choose one." });
    await setRate(actor.id, {
      family,
      subjectId,
      seasonId: seasonText ? Number(seasonText) : null,
      feeClass: (feeClass as FeeClass | undefined) ?? null,
      kind,
      amount: text(formData, "amount").trim().replace(/,/g, ""),
      currency: await rateCurrency(family, subjectId),
      effectiveFrom: text(formData, "effectiveFrom"),
    });
    revalidatePath("/admin/master-data/rates");
    return { ok: true, message: "New rate saved. The previous one now ends the day before." };
  } catch (error) {
    return toFormState(error, formData);
  }
}
