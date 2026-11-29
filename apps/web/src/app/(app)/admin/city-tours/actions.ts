"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { DraftRequest, TourDraft } from "@/modules/citytour";
import { deleteCityTour, draftTourTexts, saveCityTour, type CityTourInput } from "@/modules/citytour/server";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { isDomainError } from "@/modules/shared";
import { bool, errorState, idOrNull, ids, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const months = (fd: FormData, name: string) => ids(fd, name).filter((m) => m >= 1 && m <= 12);

/** The stop rows of the form (s0name, s0kind, s0foreign...): a row with no name is an empty row and is left out. */
function stopsFrom(fd: FormData): CityTourInput["stops"] {
  const count = Math.min(Math.max(intOrNull(fd, "stopCount") ?? 0, 0), 80);
  const stops: CityTourInput["stops"] = [];
  for (let i = 0; i < count; i++) {
    const name = str(fd, `s${i}name`);
    if (name === "") continue;
    const stopId = intOrNull(fd, `s${i}id`);
    const kind = str(fd, `s${i}kind`) === "ON_REQUEST" ? "ON_REQUEST" : "DEFAULT";
    const charge = str(fd, `s${i}charge`);
    stops.push({
      ...(stopId ? { id: stopId } : {}),
      name,
      kind,
      foreign: str(fd, `s${i}foreign`),
      foreignChild: str(fd, `s${i}foreignChild`),
      saarc: str(fd, `s${i}saarc`),
      saarcChild: str(fd, `s${i}saarcChild`),
      local: str(fd, `s${i}local`),
      localChild: str(fd, `s${i}localChild`),
      group: str(fd, `s${i}group`),
      groupSize: intOrNull(fd, `s${i}groupSize`),
      taxIncluded: bool(fd, `s${i}tax`),
      chargeKind: charge === "TUK_TUK" || charge === "ACTIVITY" ? charge : "ENTRANCE",
      paidOnSite: bool(fd, `s${i}onsite`),
      preTicked: bool(fd, `s${i}pre`),
      months: months(fd, `s${i}months`),
      notes: str(fd, `s${i}note`),
      itineraryText: str(fd, `s${i}text`),
      visitMinutes: intOrNull(fd, `s${i}minutes`),
    });
  }
  return stops;
}

export async function saveCityTourAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.CITY_TOURS_MANAGE);
  const id = idOrNull(formData);
  try {
    await saveCityTour(actor.id, id, {
      destinationId: intOrNull(formData, "destinationId") ?? 0,
      alsoDestinationIds: ids(formData, "alsoDestinationIds"),
      name: str(formData, "name"),
      durationMinutes: intOrNull(formData, "durationMinutes") ?? 0,
      distanceKm: str(formData, "distanceKm").trim() === "" ? null : Number(str(formData, "distanceKm").replace(/,/g, "")),
      description: str(formData, "description"),
      agentNote: str(formData, "agentNote"),
      introText: str(formData, "intro"),
      closingText: str(formData, "closing"),
      months: months(formData, "months"),
      active: bool(formData, "active"),
      sort: intOrNull(formData, "sort") ?? 0,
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
  revalidatePath("/admin/city-tours");
  revalidatePath("/admin/master-data/destinations");
  redirect("/admin/city-tours?saved=1");
}

export async function deleteCityTourAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.CITY_TOURS_MANAGE);
  const id = idOrNull(formData);
  if (id === null) return;
  try {
    await deleteCityTour(actor.id, id);
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  revalidatePath("/admin/city-tours");
  redirect("/admin/city-tours?saved=1");
}

/** "Draft with AI" (ADR 0016): the wording of a tour and its stops, as a draft for the form. Nothing is saved here; only names are sent to OpenAI. */
export async function draftTourTextsAction(req: DraftRequest): Promise<{ ok: true; draft: TourDraft } | { ok: false; message: string }> {
  await requirePermission(PERMISSIONS.CITY_TOURS_MANAGE);
  const tourName = String(req?.tourName ?? "").trim().slice(0, 120);
  const destinations = (Array.isArray(req?.destinations) ? req.destinations : []).map((d) => String(d).trim().slice(0, 120)).filter(Boolean).slice(0, 10);
  const stops = (Array.isArray(req?.stops) ? req.stops : []).map((s) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 80);
  if (!tourName || !stops.length) return { ok: false, message: "Give the tour a name and at least one stop first." };
  try {
    return { ok: true, draft: await draftTourTexts({ tourName, destinations, stops }) };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, message: error.message };
    return { ok: false, message: error instanceof Error ? error.message : "The draft could not be made." };
  }
}
