"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { deleteCityTour, saveCityTour, type CityTourInput } from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

/** "FOC", "free" and "-" mean free of charge: stored as 0. */
const money = (value: string) => (/^(foc|free|-)$/i.test(value.trim()) ? "0" : value.trim());

/** The stop rows of the form (s0name, s0kind, s0foreign...): a row with no name is an empty row and is left out. */
function stopsFrom(fd: FormData): CityTourInput["stops"] {
  const count = Math.min(Math.max(intOrNull(fd, "stopCount") ?? 0, 0), 60);
  const stops: CityTourInput["stops"] = [];
  for (let i = 0; i < count; i++) {
    const name = str(fd, `s${i}name`);
    if (name === "") continue;
    const stopId = intOrNull(fd, `s${i}id`);
    stops.push({
      ...(stopId ? { id: stopId } : {}),
      name,
      kind: str(fd, `s${i}kind`) === "ON_REQUEST" ? "ON_REQUEST" : "DEFAULT",
      foreign: money(str(fd, `s${i}foreign`)),
      saarc: money(str(fd, `s${i}saarc`)),
      local: money(str(fd, `s${i}local`)),
      taxIncluded: bool(fd, `s${i}tax`),
    });
  }
  return stops;
}

export async function saveCityTourAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  try {
    await saveCityTour(actor.id, id, {
      destinationId: intOrNull(formData, "destinationId") ?? 0,
      name: str(formData, "name"),
      durationMinutes: intOrNull(formData, "durationMinutes") ?? 0,
      description: str(formData, "description"),
      active: bool(formData, "active"),
      stops: stopsFrom(formData),
    });
  } catch (error) {
    if (isDomainError(error) && error.fieldErrors) {
      // the stops are many fields: say which in the message
      const first = Object.entries(error.fieldErrors).map(([k, v]) => (k.startsWith("stops") ? `Stop ${Number(k.split(".")[1] ?? 0) + 1}: ${v}` : `${k}: ${v}`));
      return { ...errorState(error, formData), message: `${error.message} ${first.join(" ")}`.trim() };
    }
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/city-tours");
  revalidatePath("/admin/master-data/destinations");
  redirect("/admin/master-data/city-tours?saved=1");
}

export async function deleteCityTourAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  if (id === null) return;
  try {
    await deleteCityTour(actor.id, id);
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  revalidatePath("/admin/master-data/city-tours");
  redirect("/admin/master-data/city-tours?saved=1");
}
