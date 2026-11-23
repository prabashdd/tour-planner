/**
 * What the Agent's Photos button shows for a destination, attraction, vehicle type or vehicle (ADR 0024): Google's photos when they are switched on and Google
 * has some, otherwise the pictures Head Office uploaded. Vehicles have no Google lookup, only uploads.
 */
import { isImageSubject, subjectsWithImages, uploadedGallery, type ImageSubject } from "./images";
import { activePlacesConfig, placePhotos, type PlacePhoto } from "./photos";

export type GalleryKind = ImageSubject;
export type Gallery = { place: string; source: "GOOGLE" | "UPLOAD"; photos: PlacePhoto[] };

export const isGalleryKind = isImageSubject;

export async function galleryFor(kind: GalleryKind, id: number, env: Record<string, string | undefined> = process.env): Promise<Gallery | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  if (kind === "destination" || kind === "attraction") {
    const google = await placePhotos(kind, id, env);
    if (google) return { place: google.place, source: "GOOGLE", photos: google.photos };
  }
  const uploaded = await uploadedGallery(kind, id);
  return uploaded ? { place: uploaded.place, source: "UPLOAD", photos: uploaded.photos } : null;
}

/**
 * Which of these subjects should show a Photos button: all of the destinations and attractions while Google's photos are on (it may have some), and the
 * subjects that have an uploaded picture otherwise (and always for vehicles, which only have uploads).
 */
export async function subjectsWithPhotos(kind: GalleryKind, ids: readonly number[], env: Record<string, string | undefined> = process.env): Promise<Set<number>> {
  if ((kind === "destination" || kind === "attraction") && (await activePlacesConfig(env))) return new Set(ids);
  return subjectsWithImages(kind, ids);
}
