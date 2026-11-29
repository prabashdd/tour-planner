import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { costingSheetEnabled } from "./feature";
import { getQuotation, startSheetQuotation } from "./server";

let w: World;
let manager: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
});
afterEach(() => {
  process.env.COSTING_SHEET_ENABLED = "true"; // the tests run with the sheet on
});

describe("the costing sheet switch (ADR 0057)", () => {
  it("with the sheet off, no one is offered it and it cannot be started; with it on, a Manager is offered it", async () => {
    const id = await completeDraft(w, manager.user, { markup: 0 });
    expect(costingSheetEnabled()).toBe(true);
    expect((await getQuotation(manager.user, id)).can).toMatchObject({ seeSheet: true, sheet: true });

    process.env.COSTING_SHEET_ENABLED = "";
    expect(costingSheetEnabled()).toBe(false);
    expect((await getQuotation(manager.user, id)).can).toMatchObject({ seeSheet: false, sheet: false });
    await expect(startSheetQuotation(manager.user)).rejects.toSatisfy((e: unknown) => isDomainError(e) && e.code === "sheet_off");
  });
});
