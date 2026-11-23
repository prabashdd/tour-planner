import { ActionForm } from "@/components/action-form";
import { Card } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { IMAGES_PER_SUBJECT, listImages, type ImageSubject } from "@/modules/masterdata/server";
import { addImageAction, removeImageAction } from "./images/actions";

/**
 * The pictures Head Office uploads for a destination, attraction, vehicle type or vehicle (ADR 0024). Agents see them in the Photos gallery when Google's
 * photos are off or have nothing for the place. Shown under the subject's edit form.
 */
export async function ImagesCard({ subject, subjectId, name, canWrite }: { subject: ImageSubject; subjectId: number; name: string; canWrite: boolean }) {
  const images = await listImages(subject, subjectId);
  return (
    <Card title={`Pictures of ${name} (${images.length})`} description={`Shown to Agents in the Photos gallery when Google's photos are off or have none for this place. Up to ${IMAGES_PER_SUBJECT} pictures, JPEG, PNG or WebP, under 4 MB each. They are resized and kept here; Google's pictures are never saved.`}>
      {images.length === 0 ? <p className="text-sm text-muted">No pictures uploaded yet.</p> : null}
      {images.length ? (
        <ul className="flex flex-wrap gap-4">
          {images.map((img, i) => (
            <li key={img.id} className="flex w-44 flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route from the database, already resized */}
              <img src={`/admin/master-data/images/${img.id}`} alt={img.caption || `${name}, picture ${i + 1}`} width={176} className="h-32 w-44 rounded-md border border-line object-cover" />
              {img.caption ? <p className="text-xs text-muted">{img.caption}</p> : null}
              {canWrite ? (
                <ActionForm action={removeImageAction} className="flex">
                  <input type="hidden" name="imageId" value={img.id} />
                  <SubmitButton variant="secondary">Remove</SubmitButton>
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canWrite && images.length < IMAGES_PER_SUBJECT ? (
        <ActionForm action={addImageAction} className="mt-4 flex flex-col gap-3">
          <input type="hidden" name="subject" value={subject} />
          <input type="hidden" name="subjectId" value={subjectId} />
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Picture
            <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="text-sm font-normal" required />
          </label>
          <label className="flex max-w-md flex-col gap-1 text-sm font-semibold">
            Caption (optional)
            <input name="caption" maxLength={120} className="h-11 rounded-md border border-line-input bg-page px-3 text-sm font-normal" />
          </label>
          <div>
            <SubmitButton>Add picture</SubmitButton>
          </div>
        </ActionForm>
      ) : null}
    </Card>
  );
}
