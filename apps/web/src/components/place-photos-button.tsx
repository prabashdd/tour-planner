import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { activePlacesConfig } from "@/modules/masterdata/server";
import { PlacePhotos } from "./place-photos";

/**
 * The Photos button, for the people allowed to see photos (Agents) and only when photos are set up and switched on in Settings. Everyone else gets nothing,
 * so no lookup is made for them. Use it next to a hotel or attraction that has been chosen.
 */
export async function PlacePhotosButton({ kind, id, name }: { kind: "property" | "attraction"; id: number; name: string }) {
  if (!(await activePlacesConfig())) return null;
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, PERMISSIONS.PLACE_PHOTOS)) return null;
  return <PlacePhotos key={`${kind}-${id}`} kind={kind} id={id} name={name} />;
}
