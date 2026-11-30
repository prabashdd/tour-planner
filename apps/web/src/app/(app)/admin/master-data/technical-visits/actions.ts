"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { saveTechnicalVisitCategory, saveTechnicalVisitPlace } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const BASE = "/admin/master-data/technical-visits";

export async function saveTechnicalVisitCategoryAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveTechnicalVisitCategory(actor.id, idOrNull(formData), {
      code: str(formData, "code"),
      description: str(formData, "description"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}

export async function saveTechnicalVisitPlaceAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveTechnicalVisitPlace(actor.id, idOrNull(formData), {
      name: str(formData, "name"),
      categoryId: intOrNull(formData, "categoryId") as number,
      location: str(formData, "location"),
      address: str(formData, "address"),
      phone: str(formData, "phone"),
      routeKind: str(formData, "routeKind") as "EN_ROUTE" | "IN_CITY",
      fromDestinationId: intOrNull(formData, "fromDestinationId") as number,
      toDestinationId: intOrNull(formData, "toDestinationId"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1#places`);
}
