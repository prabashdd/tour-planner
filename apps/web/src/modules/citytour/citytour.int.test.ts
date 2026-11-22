import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { destination } from "@/modules/masterdata/server";
import { saveSettings } from "@/modules/settings/server";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { resetDatabase } from "@/test/db";
import { cityToursAt, deleteCityTour, getCityTours, listCityToursAdmin, loadChargeRules, saveCityTour } from "./server";
import { DEFAULT_CHARGE_RULES } from "./rules";

const ACTOR = "11111111-1111-1111-1111-111111111111";
const free = (name: string, kind: "DEFAULT" | "ON_REQUEST" = "DEFAULT") => ({ name, kind, foreign: "0" });

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

let colombo: number;
let galle: number;
let yala: number;
let kataragama: number;

beforeEach(async () => {
  await resetDatabase();
  const rows = await getDb()
    .insert(destination)
    .values([{ name: "Colombo" }, { name: "Galle" }, { name: "Yala" }, { name: "Kataragama" }])
    .returning();
  [colombo, galle, yala, kataragama] = rows.map((r) => r.id) as [number, number, number, number];
});

describe("saving a city tour", () => {
  it("keeps a stop's id, adds new ones and removes the ones left out; the first tour flags the destination", async () => {
    const flag = async (id: number) => (await getDb().select().from(destination).where(eq(destination.id, id)))[0]!.cityTourAvailable;
    expect(await flag(colombo)).toBe(false);
    const { id } = await saveCityTour(ACTOR, null, { destinationId: colombo, name: "Colombo City Tour", durationMinutes: 240, stops: [free("A"), free("B")] });
    expect(await flag(colombo)).toBe(true);
    const first = (await getCityTours([id])).get(id)!;
    await saveCityTour(ACTOR, id, { destinationId: colombo, name: "Colombo City Tour", durationMinutes: 180, stops: [{ ...free("B renamed"), id: first.stops[1]!.id }, free("C")] });
    const second = (await getCityTours([id])).get(id)!;
    expect(second.durationMinutes).toBe(180);
    expect(second.stops.map((s) => s.name)).toEqual(["B renamed", "C"]);
    expect(second.stops[0]!.id).toBe(first.stops[1]!.id);
    expect(second.stops.some((s) => s.id === first.stops[0]!.id)).toBe(false);
  });

  it("stores every setting of a tour and its stops, and reads them back", async () => {
    const { id } = await saveCityTour(ACTOR, null, {
      destinationId: yala,
      alsoDestinationIds: [kataragama, yala],
      name: "Yala & Kataragama City Tour",
      durationMinutes: 480,
      description: "A day out",
      agentNote: "Wear a hat",
      months: [2, 3, 4],
      sort: 5,
      active: true,
      stops: [
        {
          name: "Yala safari",
          kind: "ON_REQUEST",
          foreign: "35",
          foreignChild: "17.50",
          saarc: "30",
          saarcChild: "15",
          local: "FOC",
          localChild: "",
          group: "55",
          groupSize: 6,
          taxIncluded: true,
          chargeKind: "ACTIVITY",
          paidOnSite: false,
          preTicked: true,
          months: [1, 2],
          notes: "Morning is best",
        },
        { ...free("Tuk Tuk temple", "DEFAULT"), chargeKind: "TUK_TUK", paidOnSite: true, preTicked: true },
      ],
    });
    const tour = (await getCityTours([id])).get(id)!;
    expect(tour).toMatchObject({ destinationId: yala, destinationNames: ["Yala", "Kataragama"], durationMinutes: 480, description: "A day out", agentNote: "Wear a hat", seasonMonths: [2, 3, 4], sort: 5 });
    expect(tour.stops[0]).toMatchObject({
      name: "Yala safari",
      kind: "ON_REQUEST",
      fees: { FOREIGN: { adult: 3500, child: 1750 }, SAARC: { adult: 3000, child: 1500 }, LOCAL: { adult: 0, child: null } },
      groupFeeCents: 5500,
      groupSize: 6,
      taxIncluded: true,
      chargeKind: "ACTIVITY",
      paidOnSite: false,
      preTicked: true,
      seasonMonths: [1, 2],
      notes: "Morning is best",
    });
    // "ticked by default" only means something for an on-request stop
    expect(tour.stops[1]).toMatchObject({ kind: "DEFAULT", chargeKind: "TUK_TUK", paidOnSite: true, preTicked: false });
  });

  it("rejects bad input with a message next to the field, and a duplicate name", async () => {
    const base = { destinationId: colombo, name: "T", durationMinutes: 240 };
    expect((await fails(saveCityTour(ACTOR, null, { ...base, stops: [] }))).fieldErrors).toHaveProperty("stops");
    expect(JSON.stringify((await fails(saveCityTour(ACTOR, null, { ...base, stops: [{ name: "X", kind: "DEFAULT", foreign: "" }] }))).fieldErrors)).toContain("Foreign fee");
    expect(JSON.stringify((await fails(saveCityTour(ACTOR, null, { ...base, stops: [{ name: "X", kind: "DEFAULT", foreign: "abc" }] }))).fieldErrors)).toContain("amount");
    expect(JSON.stringify((await fails(saveCityTour(ACTOR, null, { ...base, stops: [{ name: "X", kind: "DEFAULT", foreign: "1", saarc: "-3" }] }))).fieldErrors)).toContain("amount");
    expect((await fails(saveCityTour(ACTOR, null, { ...base, destinationId: 99999, stops: [free("A")] }))).fieldErrors).toHaveProperty("destinationId");
    expect((await fails(saveCityTour(ACTOR, null, { ...base, alsoDestinationIds: [99999], stops: [free("A")] }))).fieldErrors).toHaveProperty("destinationId");
    await saveCityTour(ACTOR, null, { ...base, stops: [free("A")] });
    expect((await fails(saveCityTour(ACTOR, null, { ...base, stops: [free("A")] }))).fieldErrors).toHaveProperty("name");
    expect((await fails(saveCityTour(ACTOR, 99999, { ...base, name: "Other", stops: [free("A")] }))).message).toContain("no longer exists");
  });

  it("deleting a tour removes its stops and destinations", async () => {
    const { id } = await saveCityTour(ACTOR, null, { destinationId: yala, alsoDestinationIds: [kataragama], name: "T", durationMinutes: 240, stops: [free("A")] });
    await deleteCityTour(ACTOR, id);
    expect(await listCityToursAdmin()).toEqual([]);
    expect((await fails(deleteCityTour(ACTOR, id))).message).toContain("no longer exists");
  });
});

describe("which tours are suggested", () => {
  it("only where the destination is flagged and the tour is on offer", async () => {
    const { id } = await saveCityTour(ACTOR, null, { destinationId: colombo, name: "T", durationMinutes: 240, stops: [free("A")] });
    expect((await cityToursAt([colombo])).map((t) => t.id)).toEqual([id]);
    await getDb().update(destination).set({ cityTourAvailable: false }).where(eq(destination.id, colombo));
    expect(await cityToursAt([colombo])).toEqual([]);
    await getDb().update(destination).set({ cityTourAvailable: true }).where(eq(destination.id, colombo));
    await saveCityTour(ACTOR, id, { destinationId: colombo, name: "T", durationMinutes: 240, active: false, stops: [free("A")] });
    expect(await cityToursAt([colombo])).toEqual([]);
    expect([...(await getCityTours([id])).keys()]).toEqual([id]); // a quotation that holds it still prices it
  });

  it("a tour in two destinations is suggested in either, once", async () => {
    const { id } = await saveCityTour(ACTOR, null, { destinationId: yala, alsoDestinationIds: [kataragama], name: "Yala & Kataragama", durationMinutes: 480, stops: [free("A")] });
    expect((await cityToursAt([yala])).map((t) => t.id)).toEqual([id]);
    expect((await cityToursAt([kataragama])).map((t) => t.id)).toEqual([id]);
    expect((await cityToursAt([yala, kataragama])).map((t) => t.id)).toEqual([id]);
    expect(await cityToursAt([galle])).toEqual([]);
    // the destination the group is in decides: unflag Kataragama and the tour is still offered from Yala only
    await getDb().update(destination).set({ cityTourAvailable: false }).where(eq(destination.id, kataragama));
    expect(await cityToursAt([kataragama])).toEqual([]);
    expect((await cityToursAt([yala])).map((t) => t.id)).toEqual([id]);
  });

  it("a tour that runs in some months is suggested only on those days", async () => {
    const { id } = await saveCityTour(ACTOR, null, { destinationId: galle, name: "Whale tour", durationMinutes: 240, months: [11, 12, 1, 2, 3, 4], stops: [free("A")] });
    expect((await cityToursAt([galle], "2027-01-11")).map((t) => t.id)).toEqual([id]);
    expect(await cityToursAt([galle], "2027-07-11")).toEqual([]);
    expect((await cityToursAt([galle])).map((t) => t.id)).toEqual([id]); // no date: no season check
  });

  it("Head Office can switch suggestions off for everyone", async () => {
    await saveCityTour(ACTOR, null, { destinationId: colombo, name: "T", durationMinutes: 240, stops: [free("A")] });
    await saveSettings("admin", [{ key: "citytour.suggest_in_planner", value: "false", version: 0 }]);
    expect(await cityToursAt([colombo])).toEqual([]);
  });
});

describe("the rules in Settings", () => {
  it("start with the confirmed rules and follow what Head Office saves", async () => {
    expect(await loadChargeRules()).toEqual(DEFAULT_CHARGE_RULES);
    await saveSettings("admin", [
      { key: "citytour.group_size", value: "4", version: 0 },
      { key: "citytour.saarc_blank_same_as_foreign", value: "false", version: 0 },
    ]);
    expect(await loadChargeRules()).toEqual({ ...DEFAULT_CHARGE_RULES, groupSize: 4, saarcBlankUsesForeign: false });
  });
});
