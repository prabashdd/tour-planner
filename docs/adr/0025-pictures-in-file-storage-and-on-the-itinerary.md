# ADR 0025: Uploaded pictures live in file storage, and go on the Itinerary and the client link

Status: accepted and built (2026-11-23). The product owner: do not save pictures in the database; and yes, show the uploaded pictures on the client link and the PDFs.

## Decision

- **File storage, not the database.** `masterdata.image` (migration 0025) keeps only a picture's subject, caption, size and two **keys** (`file_key`, `thumb_key`); there is no `bytea` column. The picture (a JPEG scaled to fit 1400 px) and its 360 px copy are files:
  - **UAT and production:** private **Vercel Blob** (the plan in `docs/hosting-plan.md`), with `BLOB_READ_WRITE_TOKEN` set per environment. Nothing is public; the files are read back only through our own routes, which check who may see them.
  - **Local development:** a folder on D (`UPLOADS_DIR`, default `apps/web/.data/uploads`, git-ignored).
  - UAT or production **without the token refuse** to save or read pictures and say storage is not set up (a serverless disk is not kept).
  - The code is `shared/storage.ts` (`putFile`, `getFile`, `deleteFiles`, `fileKey`). Keys are made by the code (`images/<subject>/<id>/<random>.jpg`); `fileKey` rejects any other shape.
- **Order of writes.** A picture's files are written first, then its row; if the row cannot be kept (a limit, a missing subject) the files are removed again. Removing a picture deletes its row, then its files (a file that cannot be removed only wastes space).
- **The Itinerary PDF** carries the pictures Head Office uploaded: on each day the picture of its destination (on the first day in that destination) and of up to two planned attractions, with their names, and, under "Your transport", the vehicle's (the booked vehicle's own picture, otherwise its type's). It is each subject's first picture. The vouchers carry no pictures. A picture that cannot be read leaves a gap, never a failed document. Pictures are read when the document is made, so a changed picture shows from the next version ("Reissue").
- **The client link** shows the same pictures on its day cards and a "Your vehicle" card, loaded through `/c/[token]/image/[imageId]`. That route serves only a picture the trip itself shows, only to a live link (a switched-off or unknown link answers 404), and is rate-limited per address.
- **Agents** keep the Photos gallery (ADR 0024) and also see these through it.

## Trade-offs

- A separate service (Blob) and one more setting per environment; without it, uploads do not work in UAT or production.
- A picture is read from file storage on each view (the client link sets a 5 minute private cache), so there is a small delay and Blob read operations to pay for (cents).
- Pictures are not in the database, so they are not in the nightly `pg_dump`; they are in Blob, which is the second copy. Local development files are not backed up.
- Hotels still have no pictures (ADR 0022).
