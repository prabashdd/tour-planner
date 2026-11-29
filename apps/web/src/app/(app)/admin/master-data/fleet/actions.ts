"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { saveDriver, saveVehicle, saveVehicleType } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const BASE = "/admin/master-data/fleet";
const done = (): never => {
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
};

export async function saveVehicleTypeAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveVehicleType(actor.id, idOrNull(formData), {
      name: str(formData, "name"),
      minCapacity: intOrNull(formData, "minCapacity") as number,
      maxCapacity: intOrNull(formData, "maxCapacity") as number,
      suggestMaxCapacity: intOrNull(formData, "suggestMaxCapacity"),
      guideRule: str(formData, "guideRule") as "OPTIONAL" | "NATIONAL_COMPULSORY",
      expresswayCategory: intOrNull(formData, "expresswayCategory"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  return done();
}

export async function saveVehicleAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveVehicle(actor.id, idOrNull(formData), {
      registrationNo: str(formData, "registrationNo"),
      typeId: intOrNull(formData, "typeId") as number,
      seatingCapacity: intOrNull(formData, "seatingCapacity") as number,
      method: str(formData, "method") as "CONTRACTED" | "OWNED",
      ownerName: str(formData, "ownerName"),
      insuranceCompany: str(formData, "insuranceCompany"),
      policyNumber: str(formData, "policyNumber"),
      insuranceExpiry: str(formData, "insuranceExpiry"),
      revenueLicenseExpiry: str(formData, "revenueLicenseExpiry"),
      driverId: intOrNull(formData, "driverId"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  return done();
}

export async function saveDriverAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveDriver(actor.id, idOrNull(formData), {
      name: str(formData, "name"),
      shortName: str(formData, "shortName"),
      phone: str(formData, "phone"),
      licenseNo: str(formData, "licenseNo"),
      role: str(formData, "role") as "DRIVER" | "ASSISTANT",
      isChauffeurGuide: bool(formData, "isChauffeurGuide"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  return done();
}
