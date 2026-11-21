import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { getDb } from "@/modules/shared/server";
import { activityDirectory, destinationDirectory, guideDirectory, hotelDirectory, publishedInfoArticles, transportDirectory } from "./server";
import * as t from "./schema";

let kandy: number;
let ella: number;

beforeEach(async () => {
  await resetDatabase();
  const db = getDb();
  const [k, e] = await db.insert(t.destination).values([{ name: "Kandy", region: "Central" }, { name: "Ella" }]).returning();
  kandy = k!.id;
  ella = e!.id;
  await db.insert(t.infoArticle).values([
    { category: "VISA", title: "Electronic Travel Authorisation", body: "Most visitors apply online before they fly.", published: true },
    { category: "WEATHER", destinationId: kandy, title: "Kandy in the rains", body: "Showers most afternoons from October.", published: true },
    { category: "TRAVEL_TIP", title: "Draft note", body: "Not ready.", published: false },
    { category: "DESTINATION", destinationId: ella, title: "Ella walks", body: "Little Adam's Peak at sunrise.", published: true },
    { category: "DESTINATION", destinationId: ella, title: "Ella trains", body: "Book seats early.", published: true },
  ]);
  const [hill] = await db.insert(t.property).values([{ name: "Hill Hotel", destinationId: kandy, starRating: 4, rated: true, source: "MANUAL", phone: "+94 81 000 0000" }, { name: "Closed Lodge", destinationId: ella, rated: true, source: "MANUAL", active: false }]).returning();
  await db.insert(t.attraction).values([{ destinationId: kandy, name: "Temple of the Tooth", visitMinutes: 90 }, { destinationId: ella, name: "Nine Arch Bridge", visitMinutes: 45, active: false }]);
  await db.insert(t.vehicleType).values([{ name: "Car", minCapacity: 1, maxCapacity: 2, sort: 1 }, { name: "Mini Coach", minCapacity: 10, maxCapacity: 14, guideRule: "NATIONAL_COMPULSORY", sort: 2 }]);
  const [english, german] = await db.insert(t.language).values([{ name: "English" }, { name: "German" }]).returning();
  const [guide] = await db.insert(t.guide).values([{ guideNo: "G-1", name: "Kamal Perera", town: "Kandy", phone: "+94 77 111 2222", email: "kamal@example.test" }, { guideNo: "G-2", name: "Retired Guide", active: false }]).returning();
  await db.insert(t.guideLanguage).values([{ guideId: guide!.id, languageId: english!.id }, { guideId: guide!.id, languageId: german!.id }]);
  expect(hill).toBeDefined();
});

describe("Info directories (FR-16.1)", () => {
  it("articles: only the published ones, searchable by word, topic and destination", async () => {
    const all = await publishedInfoArticles();
    expect(all.map((a) => a.title).sort()).toEqual(["Electronic Travel Authorisation", "Ella trains", "Ella walks", "Kandy in the rains"]);
    expect((await publishedInfoArticles({ q: "showers" })).map((a) => a.title)).toEqual(["Kandy in the rains"]); // matches the body too
    expect((await publishedInfoArticles({ category: "VISA" })).map((a) => a.title)).toEqual(["Electronic Travel Authorisation"]);
    expect((await publishedInfoArticles({ destinationId: kandy }))[0]).toMatchObject({ destinationName: "Kandy" });
    expect(await publishedInfoArticles({ q: "100%_" })).toEqual([]); // wildcard characters are literal
  });

  it("destinations count their active hotels, activities and published articles", async () => {
    const rows = await destinationDirectory();
    expect(rows.find((d) => d.name === "Kandy")).toMatchObject({ hotels: 1, activities: 1, articles: 1, region: "Central" });
    expect(rows.find((d) => d.name === "Ella")).toMatchObject({ hotels: 0, activities: 0, articles: 2 });
    expect((await destinationDirectory({ q: "kan" })).map((d) => d.name)).toEqual(["Kandy"]);
  });

  it("hotels and activities: active ones only, filtered by destination or word", async () => {
    expect((await hotelDirectory()).map((h) => h.name)).toEqual(["Hill Hotel"]);
    expect((await hotelDirectory({ destinationId: ella })).length).toBe(0);
    expect((await hotelDirectory({ q: "kandy" })).map((h) => h.name)).toEqual(["Hill Hotel"]); // by the destination's name too
    expect((await activityDirectory()).map((a) => a.name)).toEqual(["Temple of the Tooth"]);
    expect((await activityDirectory({ destinationId: ella })).length).toBe(0);
  });

  it("transport lists the vehicle types with the guide rule", async () => {
    expect((await transportDirectory()).map((v) => [v.name, v.maxCapacity, v.nationalGuideCompulsory])).toEqual([["Car", 2, false], ["Mini Coach", 14, true]]);
  });

  it("guides: active ones with their languages, and no phone number or email", async () => {
    const guides = await guideDirectory();
    expect(guides).toEqual([{ id: expect.any(Number), name: "Kamal Perera", type: "NATIONAL_GUIDE", town: "Kandy", languages: ["English", "German"] }]);
    expect(JSON.stringify(guides)).not.toMatch(/\+94 77|kamal@/);
    expect((await guideDirectory({ q: "nobody" })).length).toBe(0);
  });
});
