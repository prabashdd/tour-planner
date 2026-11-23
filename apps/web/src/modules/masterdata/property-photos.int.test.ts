import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { addPropertyPhoto, documentPhotos, listPropertyPhotos, PHOTOS_PER_HOTEL, propertyPhotoImage, removePropertyPhoto } from "./server";
import * as md from "./server";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

/** A real picture, in the format asked for. */
const picture = (format: "png" | "jpeg" | "webp" = "png", width = 2400, height = 1600) =>
  sharp({ create: { width, height, channels: 3, background: "#3366aa" } })[format]().toBuffer();

let hotelId: number;
let actor: string;

beforeEach(async () => {
  await resetDatabase();
  const admin = await makeUser("ADMIN");
  actor = admin.id;
  const db = getDb();
  const [dest] = await db.insert(md.destination).values({ name: "Kandy" }).returning();
  const [hotel] = await db.insert(md.property).values({ name: "Hill Hotel", destinationId: dest!.id }).returning();
  hotelId = hotel!.id;
});

describe("Head Office's photos of a hotel (ADR 0018)", () => {
  it("keeps a picture as a resized JPEG with a small copy, in order", async () => {
    const first = await addPropertyPhoto(actor, hotelId, await picture("png"), "The pool");
    await addPropertyPhoto(actor, hotelId, await picture("webp"), "");
    const list = await listPropertyPhotos(hotelId);
    expect(list.map((p) => p.caption)).toEqual(["The pool", ""]);
    expect(list[0]).toMatchObject({ id: first.id, width: 1400, height: 933 }); // scaled down to fit 1400
    const full = await propertyPhotoImage(hotelId, first.id, "full");
    const thumb = await propertyPhotoImage(hotelId, first.id, "thumb");
    expect((await sharp(full!).metadata()).format).toBe("jpeg");
    expect((await sharp(thumb!).metadata()).width).toBe(360);
    expect(thumb!.length).toBeLessThan(full!.length);
    expect(await propertyPhotoImage(hotelId + 1, first.id, "full")).toBeNull(); // only through its own hotel
  });

  it("does not enlarge a small picture", async () => {
    const { id } = await addPropertyPhoto(actor, hotelId, await picture("jpeg", 500, 300), "");
    expect((await listPropertyPhotos(hotelId)).find((p) => p.id === id)).toMatchObject({ width: 500, height: 300 });
  });

  it("refuses something that is not a picture, an empty file, a huge one, and a seventh photo", async () => {
    expect((await fails(addPropertyPhoto(actor, hotelId, new TextEncoder().encode("<svg onload=alert(1)></svg>"), ""))).fieldErrors).toHaveProperty("photo");
    expect((await fails(addPropertyPhoto(actor, hotelId, new Uint8Array(), ""))).fieldErrors).toHaveProperty("photo");
    expect((await fails(addPropertyPhoto(actor, hotelId, new Uint8Array(4 * 1024 * 1024 + 1), ""))).message).toMatch(/too large/);
    expect((await fails(addPropertyPhoto(actor, 999999, await picture(), ""))).code).toBe("not_found");
    for (let i = 0; i < PHOTOS_PER_HOTEL; i++) await addPropertyPhoto(actor, hotelId, await picture("jpeg", 300, 200), "");
    expect((await fails(addPropertyPhoto(actor, hotelId, await picture(), ""))).message).toMatch(/up to 6 photos/);
  });

  it("removes a photo, and gives the documents the first two of each hotel", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 3; i++) ids.push((await addPropertyPhoto(actor, hotelId, await picture("jpeg", 400, 300), `Photo ${i + 1}`)).id);
    const docs = await documentPhotos([hotelId, hotelId], 2);
    expect(docs.get(hotelId)!.map((p) => p.caption)).toEqual(["Photo 1", "Photo 2"]);
    await removePropertyPhoto(actor, hotelId, ids[0]!);
    expect((await documentPhotos([hotelId], 2)).get(hotelId)!.map((p) => p.caption)).toEqual(["Photo 2", "Photo 3"]);
    expect((await fails(removePropertyPhoto(actor, hotelId, ids[0]!))).code).toBe("not_found");
    expect((await documentPhotos([])).size).toBe(0);
  });
});
