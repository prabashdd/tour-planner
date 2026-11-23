"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { addImage, isImageSubject, removeImage } from "@/modules/masterdata/server";
import { errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

/** The master data screen a subject's pictures are shown on, to refresh it after a change. */
const PAGE = { destination: "/admin/master-data/destinations", attraction: "/admin/master-data/attractions", vehicle_type: "/admin/master-data/fleet", vehicle: "/admin/master-data/fleet" } as const;

/** Add a picture to a destination, attraction, vehicle type or vehicle. The browser sends the picture; it is checked, resized and kept as a JPEG (ADR 0024). */
export async function addImageAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const subject = str(formData, "subject");
  const subjectId = idOrNull(formData, "subjectId");
  const file = formData.get("photo");
  if (!isImageSubject(subject) || subjectId === null) return { ok: false, message: "That request was not understood." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a picture to add.", fieldErrors: { photo: "Choose a picture" } };
  try {
    await addImage(actor.id, subject, subjectId, new Uint8Array(await file.arrayBuffer()), str(formData, "caption"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(PAGE[subject]);
  return { ok: true, message: "Picture added." };
}

export async function removeImageAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const imageId = intOrNull(formData, "imageId");
  if (imageId === null || Number.isNaN(imageId)) return { ok: false, message: "That request was not understood." };
  try {
    const { subject } = await removeImage(actor.id, imageId);
    revalidatePath(PAGE[subject]);
  } catch (error) {
    return errorState(error, formData);
  }
  return { ok: true, message: "Picture removed." };
}
