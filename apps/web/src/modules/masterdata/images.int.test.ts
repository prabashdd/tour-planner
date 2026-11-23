import { readdir } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { auditLog, fileKey, getDb, getFile } from "@/modules/shared/server";
import { forgetPlacePhotos } from "./photos";
import { galleryFor, subjectsWithPhotos } from "./gallery";
import { addImage, IMAGES_PER_SUBJECT, imageBytes, listImages, removeImage, subjectsWithImages, uploadedGallery } from "./images";
import * as t from "./schema";

const ACTOR = "11111111-1111-1111-1111-111111111111";
const GOOGLE = { GOOGLE_PLACES_API_KEY: "k", GOOGLE_PLACES_BASE_URL: "https://places.example" };

const picture = (width = 1600, height = 900) => sharp({ create: { width, height, channels: 3, background: "#336699" } }).png().toBuffer();

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

let kandy: typeof t.destination.$inferSelect;
let temple: typeof t.attraction.$inferSelect;
let vanType: typeof t.vehicleType.$inferSelect;
let van: typeof t.vehicle.$inferSelect;

beforeEach(async () => {
  await resetDatabase();
  forgetPlacePhotos();
  const db = getDb();
  [kandy] = (await db.insert(t.destination).values({ name: "Kandy" }).returning()) as [typeof kandy];
  [temple] = (await db.insert(t.attraction).values({ destinationId: kandy.id, name: "Temple of the Tooth", pricingMethod: "PER_PERSON", visitMinutes: 90 }).returning()) as [typeof temple];
  [vanType] = (await db.insert(t.vehicleType).values({ name: "Van", minCapacity: 3, maxCapacity: 9, guideRule: "OPTIONAL", sort: 1 }).returning()) as [typeof vanType];
  [van] = (await db.insert(t.vehicle).values({ registrationNo: "CAB-1234", typeId: vanType.id, seatingCapacity: 9 }).returning()) as [typeof van];
});

/** Google as the app sees it: a search that returns an id, and a details request that returns photos. */
function google(title: string, photos = 2) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.endsWith(":searchText")) return new Response(JSON.stringify({ places: [{ id: "ChIJtest1", displayName: { text: title } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ id: "ChIJtest1", photos: Array.from({ length: photos }, (_, i) => ({ name: `places/ChIJtest1/photos/n${i}`, widthPx: 100, heightPx: 80 })) }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
}

describe("uploaded pictures (ADR 0024)", () => {
  it("keeps a picture resized as a JPEG with a small copy, and lists it with its caption", async () => {
    const { id } = await addImage(ACTOR, "destination", kandy.id, await picture(), "  The lake  ");
    expect(await listImages("destination", kandy.id)).toEqual([{ id, caption: "The lake", width: 1400, height: 788 }]); // scaled to fit 1400, caption trimmed
    const full = await imageBytes(id, "full");
    const thumb = await imageBytes(id, "thumb");
    expect((await sharp(full!).metadata()).format).toBe("jpeg");
    expect((await sharp(thumb!).metadata()).width).toBe(360);
    expect(await listImages("attraction", kandy.id)).toEqual([]); // a picture belongs to one kind of subject
    expect(await getDb().select().from(auditLog).where(eq(auditLog.action, "masterdata.image_created"))).toHaveLength(1);
  });

  it("refuses what is not a picture, a file that is too big, an empty file and a subject that does not exist", async () => {
    expect((await fails(addImage(ACTOR, "destination", kandy.id, new TextEncoder().encode("not a picture"), ""))).message).toContain("not a picture");
    expect((await fails(addImage(ACTOR, "destination", kandy.id, new Uint8Array(0), ""))).fieldErrors).toHaveProperty("photo");
    expect((await fails(addImage(ACTOR, "destination", kandy.id, new Uint8Array(5 * 1024 * 1024), ""))).message).toContain("too large");
    expect((await fails(addImage(ACTOR, "destination", 999999, await picture(), ""))).code).toBe("not_found");
    expect((await fails(addImage(ACTOR, "vehicle", 999999, await picture(), ""))).code).toBe("not_found");
    expect(await listImages("destination", kandy.id)).toEqual([]);
  });

  it("keeps up to six pictures of a subject, and a removed one makes room", async () => {
    const file = await picture(200, 200);
    for (let i = 0; i < IMAGES_PER_SUBJECT; i++) await addImage(ACTOR, "attraction", temple.id, file, `Picture ${i + 1}`);
    expect((await fails(addImage(ACTOR, "attraction", temple.id, file, "One too many"))).fieldErrors).toHaveProperty("photo");
    const [first] = await listImages("attraction", temple.id);
    expect(await removeImage(ACTOR, first!.id)).toEqual({ subject: "attraction", subjectId: temple.id });
    await addImage(ACTOR, "attraction", temple.id, file, "Room again");
    expect((await listImages("attraction", temple.id)).map((i) => i.caption)).toEqual(["Picture 2", "Picture 3", "Picture 4", "Picture 5", "Picture 6", "Room again"]);
    expect((await fails(removeImage(ACTOR, first!.id))).code).toBe("not_found");
  });

  it("says which subjects have a picture, counting a vehicle whose type has one", async () => {
    const file = await picture(200, 200);
    await addImage(ACTOR, "destination", kandy.id, file, "");
    await addImage(ACTOR, "vehicle_type", vanType.id, file, "");
    expect([...(await subjectsWithImages("destination", [kandy.id, 999]))]).toEqual([kandy.id]);
    expect([...(await subjectsWithImages("attraction", [temple.id]))]).toEqual([]);
    expect([...(await subjectsWithImages("vehicle", [van.id]))]).toEqual([van.id]); // its type has one
    expect([...(await subjectsWithImages("vehicle", []))]).toEqual([]);
  });
});

describe("where the pictures are kept (ADR 0025)", () => {
  it("keeps the files in file storage and only their keys in the database, and removes the files with the picture", async () => {
    const columns = await getDb().execute(sql`select column_name, data_type from information_schema.columns where table_schema = 'masterdata' and table_name = 'image'`);
    expect((columns as unknown as { rows: { column_name: string; data_type: string }[] }).rows.some((c) => c.data_type === "bytea")).toBe(false); // no picture bytes in the database

    const { id } = await addImage(ACTOR, "destination", kandy.id, await picture(), "");
    const [row] = await getDb().select().from(t.image).where(eq(t.image.id, id));
    expect(row!.fileKey).toMatch(/^images\/destination\/\d+\/[0-9a-f-]{36}\.jpg$/);
    expect(row!.thumbKey).toMatch(/-thumb\.jpg$/);
    expect((await sharp((await getFile(row!.fileKey))!).metadata()).width).toBe(1400);
    expect((await imageBytes(id, "thumb"))!.equals((await getFile(row!.thumbKey))!)).toBe(true);

    await removeImage(ACTOR, id);
    expect(await getFile(row!.fileKey)).toBeNull();
    expect(await getFile(row!.thumbKey)).toBeNull();
    expect(await imageBytes(id, "full")).toBeNull();
  });

  it("leaves no stray files behind when a picture is refused after it was written", async () => {
    const file = await picture(200, 200);
    for (let i = 0; i < IMAGES_PER_SUBJECT; i++) await addImage(ACTOR, "attraction", temple.id, file, "");
    await fails(addImage(ACTOR, "attraction", temple.id, file, "one too many"));
    const folder = path.join(process.env.UPLOADS_DIR!, "images", "attraction", String(temple.id));
    expect((await readdir(folder)).length).toBe(IMAGES_PER_SUBJECT * 2); // a picture and its small copy each, no more
  });

  it("only accepts keys of the shape the code makes", () => {
    expect(fileKey("images/destination/7/3f2a.jpg")).toBe("images/destination/7/3f2a.jpg");
    for (const bad of ["../secrets.txt", "images/../x.jpg", "/etc/passwd", "images//x.jpg", "Images/x.jpg", "images/x y.jpg", ""]) expect(() => fileKey(bad)).toThrow();
  });
});

describe("the gallery: Google first, then what was uploaded", () => {
  it("shows the uploaded pictures when Google's photos are off, and nothing when there are none", async () => {
    expect(await galleryFor("destination", kandy.id, {})).toBeNull();
    await addImage(ACTOR, "destination", kandy.id, await picture(), "");
    const found = await galleryFor("destination", kandy.id, {});
    expect(found).toMatchObject({ place: "Kandy", source: "UPLOAD" });
    expect(found!.photos.map((p) => p.name)).toEqual([expect.stringMatching(/^upload:\d+$/)]);
    expect(found!.photos[0]).toMatchObject({ author: null, widthPx: 1400 });
  });

  it("prefers Google's photos when it has some, and falls back to the uploads when it has none", async () => {
    await addImage(ACTOR, "attraction", temple.id, await picture(), "");
    vi.stubGlobal("fetch", google("Temple of the Tooth Kandy", 2));
    try {
      expect(await galleryFor("attraction", temple.id, GOOGLE)).toMatchObject({ source: "GOOGLE", photos: [expect.anything(), expect.anything()] });
      forgetPlacePhotos();
      vi.stubGlobal("fetch", google("Temple of the Tooth Kandy", 0)); // Google knows the place but has no photos
      expect(await galleryFor("attraction", temple.id, GOOGLE)).toMatchObject({ source: "UPLOAD" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("has uploads only for vehicles, and a vehicle without its own shows its type's", async () => {
    expect(await galleryFor("vehicle", van.id)).toBeNull();
    await addImage(ACTOR, "vehicle_type", vanType.id, await picture(), "");
    expect(await galleryFor("vehicle", van.id)).toMatchObject({ place: "Van", source: "UPLOAD" });
    await addImage(ACTOR, "vehicle", van.id, await picture(), "");
    expect(await galleryFor("vehicle", van.id)).toMatchObject({ place: "CAB-1234", source: "UPLOAD" });
    expect(await uploadedGallery("vehicle", 999999)).toBeNull();
    expect(await galleryFor("vehicle", 0)).toBeNull();
  });

  it("shows a Photos button for every destination while Google is on, and only for those with uploads when it is off", async () => {
    const [other] = await getDb().insert(t.destination).values({ name: "Galle" }).returning();
    await addImage(ACTOR, "destination", kandy.id, await picture(), "");
    expect([...(await subjectsWithPhotos("destination", [kandy.id, other!.id], GOOGLE))].sort()).toEqual([kandy.id, other!.id].sort());
    expect([...(await subjectsWithPhotos("destination", [kandy.id, other!.id], {}))]).toEqual([kandy.id]);
    expect([...(await subjectsWithPhotos("vehicle_type", [vanType.id], GOOGLE))]).toEqual([]); // vehicles never use Google
  });
});
