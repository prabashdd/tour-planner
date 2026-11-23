import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { subjectsWithPhotos, type GalleryKind } from "@/modules/masterdata/server";
import { PlacePhotos } from "./place-photos";

/**
 * Which of these destinations, attractions, vehicle types or vehicles should show a Photos button to the signed-in user: nobody but Agents, and only
 * where there can be something to see (Google's photos are on, or Head Office uploaded a picture; ADR 0024). A page that draws many buttons asks this once.
 */
export async function photoButtonIds(kind: GalleryKind, ids: readonly number[]): Promise<Set<number>> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, PERMISSIONS.PLACE_PHOTOS)) return new Set();
  return subjectsWithPhotos(kind, ids);
}

/** The Photos button for one chosen destination, attraction, vehicle type or vehicle; nothing when there is nothing to see or the user may not. */
export async function PlacePhotosButton({ kind, id, name }: { kind: GalleryKind; id: number; name: string }) {
  if (!(await photoButtonIds(kind, [id])).has(id)) return null;
  return <PlacePhotos key={`${kind}-${id}`} kind={kind} id={id} name={name} />;
}
