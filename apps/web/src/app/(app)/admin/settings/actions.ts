"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { isDomainError } from "@/modules/shared";
import { SETTING_DEFINITIONS, findDefinition, groupIsAdminOnly } from "@/modules/settings";
import { resetSetting, saveSettings } from "@/modules/settings/server";
import { text, toFormState, type FormState } from "@/lib/form-state";

/** Save every setting of one group. Unchecked checkboxes are not sent, so each boolean has a hidden "false" before its checkbox. */
export async function saveSettingsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const group = text(formData, "group");
  const defs = SETTING_DEFINITIONS.filter((d) => d.group === group);
  if (defs.length === 0) return { ok: false, message: "Unknown settings group." };
  if (groupIsAdminOnly(defs[0]!.group) && actor.role !== "ADMIN") return { ok: false, message: "Only a Head Office administrator can change these settings." };

  const changes = defs.map((def) => {
    const sent = formData.getAll(`s:${def.key}`).filter((v): v is string => typeof v === "string");
    return { key: def.key, value: sent.length ? sent[sent.length - 1] : "", version: Number(text(formData, `v:${def.key}`)) || 0 };
  });

  try {
    const { changed } = await saveSettings(actor.id, changes);
    revalidatePath("/admin/settings");
    return { ok: true, message: changed.length === 0 ? "Nothing was changed." : `Saved ${changed.length} ${changed.length === 1 ? "change" : "changes"}.` };
  } catch (error) {
    // Field errors are keyed by setting key; the typed values come back so the form does not lose them.
    return toFormState(error, formData);
  }
}

/** One "Reset to default" button inside the group form: the key is bound to the button (`resetSettingAction.bind(null, key)`). */
export async function resetSettingAction(key: string, formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  if (groupIsAdminOnly(findDefinition(key)?.group) && actor.role !== "ADMIN") return;
  try {
    await resetSetting(actor.id, key, Number(text(formData, `v:${key}`)) || 0);
  } catch (error) {
    if (!isDomainError(error)) throw error; // a stale page: the refresh below shows the current value
  }
  revalidatePath("/admin/settings");
}
