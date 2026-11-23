"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import {
  addPropertyPhoto,
  removePropertyPhoto,
  saveChildRules,
  saveDietary,
  saveInclusions,
  saveProperty,
  saveRoom,
  setContractStatus,
  type ChildRuleInput,
} from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, ids, intOrNull, numOrNull, str } from "@/lib/form-data";
import { text, toFormState, type FormState } from "@/lib/form-state";

/** Activate a draft contract (so it is quoted from) or end an active one. */
export async function setContractStatusAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const status = text(formData, "status");
  const contractId = Number(text(formData, "contractId"));
  if (!Number.isInteger(contractId) || (status !== "ACTIVE" && status !== "ENDED")) return { ok: false, message: "That request was not understood." };
  try {
    await setContractStatus(actor.id, contractId, status);
    revalidatePath(`/admin/master-data/hotels/${text(formData, "propertyId")}`);
    return { ok: true, message: status === "ACTIVE" ? "Contract activated." : "Contract ended." };
  } catch (error) {
    return toFormState(error, formData);
  }
}

// ---- editing a hotel (FR-17.1, FR-17.3, FR-17.8)

const hotelPath = (id: number | string) => `/admin/master-data/hotels/${id}/edit`;

export async function saveHotelAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  let savedId: number;
  try {
    const enumOrNull = <T extends string>(name: string) => (str(formData, name) === "" ? null : (str(formData, name) as T));
    const input = {
      name: str(formData, "name"),
      code: str(formData, "code"),
      legalName: str(formData, "legalName"),
      typeId: intOrNull(formData, "typeId"),
      destinationId: intOrNull(formData, "destinationId") as number,
      address: str(formData, "address"),
      starRating: intOrNull(formData, "starRating"),
      phone: str(formData, "phone"),
      email: str(formData, "email"),
      website: str(formData, "website"),
      childrenAllowed: bool(formData, "childrenAllowed"),
      babyCot: enumOrNull<"COMPLIMENTARY" | "CHARGEABLE" | "ON_REQUEST" | "NOT_AVAILABLE">("babyCot"),
      extraBeds: enumOrNull<"AVAILABLE" | "ON_REQUEST" | "NOT_AVAILABLE">("extraBeds"),
      checkInTime: str(formData, "checkInTime"),
      checkOutTime: str(formData, "checkOutTime"),
      vatRegistered: bool(formData, "vatRegistered"),
      paymentTerms: str(formData, "paymentTerms"),
      notes: str(formData, "notes"),
      active: bool(formData, "active"),
    };
    savedId = (await saveProperty(actor.id, id, input)).id;
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/hotels");
  redirect(`${hotelPath(savedId)}?saved=1`);
}

export async function saveRoomAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const propertyId = idOrNull(formData, "propertyId");
  if (propertyId === null) return { ok: false, message: "That request was not understood." };
  try {
    await saveRoom(actor.id, propertyId, idOrNull(formData, "roomId"), {
      name: str(formData, "name"),
      categoryId: intOrNull(formData, "categoryId"),
      pricingUnit: str(formData, "pricingUnit") as "ROOM" | "UNIT",
      unitCount: intOrNull(formData, "unitCount"),
      bedrooms: intOrNull(formData, "bedrooms"),
      maxTotal: intOrNull(formData, "maxTotal"),
      maxAdults: intOrNull(formData, "maxAdults"),
      maxChildren: intOrNull(formData, "maxChildren"),
      maxExtraBeds: intOrNull(formData, "maxExtraBeds"),
      notes: str(formData, "notes"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(hotelPath(propertyId));
  redirect(`${hotelPath(propertyId)}?saved=1`);
}

/** The child rule editor posts rows named rules.<n>.<field>; a row with both ages blank is ignored. */
export async function saveChildRulesAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const propertyId = idOrNull(formData, "propertyId");
  if (propertyId === null) return { ok: false, message: "That request was not understood." };
  try {
    const count = Math.min(Number(str(formData, "rowCount")) || 0, 30);
    const rows: ChildRuleInput[] = [];
    for (let i = 0; i < count; i++) {
      const p = `rules.${i}.`;
      if (str(formData, `${p}ageFrom`).trim() === "" && str(formData, `${p}ageTo`).trim() === "") continue;
      const opt = (name: string) => (str(formData, `${p}${name}`) === "" ? null : str(formData, `${p}${name}`));
      rows.push({
        ageFrom: numOrNull(formData, `${p}ageFrom`) as number,
        ageTo: numOrNull(formData, `${p}ageTo`) as number,
        bedArrangement: str(formData, `${p}bedArrangement`) as "SHARING" | "EXTRA_BED",
        stayPolicy: str(formData, `${p}stayPolicy`) as ChildRuleInput["stayPolicy"],
        mealPolicy: opt("mealPolicy") as ChildRuleInput["mealPolicy"],
        breakfastPolicy: opt("breakfastPolicy") as ChildRuleInput["breakfastPolicy"],
        notes: str(formData, `${p}notes`),
      });
    }
    await saveChildRules(actor.id, propertyId, rows);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(hotelPath(propertyId));
  redirect(`${hotelPath(propertyId)}?saved=1`);
}

export async function saveDietaryAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const propertyId = idOrNull(formData, "propertyId");
  if (propertyId === null) return { ok: false, message: "That request was not understood." };
  try {
    const served = ids(formData, "served");
    const onRequest = new Set(ids(formData, "onRequest"));
    await saveDietary(actor.id, propertyId, [...new Set([...served, ...onRequest])].map((dietaryId) => ({ dietaryId, onRequest: onRequest.has(dietaryId) && !served.includes(dietaryId) })));
  } catch (error) {
    return errorState(error, formData, ["served", "onRequest"]);
  }
  revalidatePath(hotelPath(propertyId));
  redirect(`${hotelPath(propertyId)}?saved=1`);
}

export async function saveInclusionsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const propertyId = idOrNull(formData, "propertyId");
  if (propertyId === null) return { ok: false, message: "That request was not understood." };
  try {
    const offered = [...formData.keys()].filter((k) => k.startsWith("inc.") && formData.get(k) === "on").map((k) => Number(k.slice(4)));
    await saveInclusions(actor.id, propertyId, offered.map((inclusionId) => ({ inclusionId, cost: str(formData, `cost.${inclusionId}`) })));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(hotelPath(propertyId));
  redirect(`${hotelPath(propertyId)}?saved=1`);
}

// ---- photos of a hotel, kept for the Itinerary PDF (ADR 0018)

/** Add a photo of a hotel. The browser sends the picture; it is checked, resized and kept as a JPEG. */
export async function addHotelPhotoAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const propertyId = idOrNull(formData, "propertyId");
  const file = formData.get("photo");
  if (propertyId === null) return { ok: false, message: "That request was not understood." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a picture to add.", fieldErrors: { photo: "Choose a picture" } };
  try {
    await addPropertyPhoto(actor.id, propertyId, new Uint8Array(await file.arrayBuffer()), str(formData, "caption"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/admin/master-data/hotels/${propertyId}`);
  return { ok: true, message: "Photo added." };
}

export async function removeHotelPhotoAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const propertyId = idOrNull(formData, "propertyId");
  const photoId = intOrNull(formData, "photoId");
  if (propertyId === null || photoId === null || Number.isNaN(photoId)) return { ok: false, message: "That request was not understood." };
  try {
    await removePropertyPhoto(actor.id, propertyId, photoId);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/admin/master-data/hotels/${propertyId}`);
  return { ok: true, message: "Photo removed." };
}
