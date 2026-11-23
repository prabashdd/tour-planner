import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { activePlacesConfig } from "@/modules/masterdata/server";
import { PlacePhotos } from "./place-photos";

/** Whether photos are set up and switched on in Settings AND the signed-in user may see them (Agents). A page that draws many buttons asks this once. */
export async function canSeePlacePhotos(): Promise<boolean> {
  if (!(await activePlacesConfig())) return false;
  const user = await getCurrentUser();
  return !!user && hasPermission(user, PERMISSIONS.PLACE_PHOTOS);
}

/**
 * The Photos button, for the people allowed to see photos (Agents) and only when photos are set up and switched on in Settings. Everyone else gets nothing,
 * so no lookup is made for them. Use it next to a destination or attraction that has been chosen.
 */
export async function PlacePhotosButton({ kind, id, name }: { kind: "destination" | "attraction"; id: number; name: string }) {
  if (!(await canSeePlacePhotos())) return null;
  return <PlacePhotos key={`${kind}-${id}`} kind={kind} id={id} name={name} />;
}
