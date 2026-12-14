import { Document, Page, View, renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { Icon, ICON_NAMES } from "./icons";

describe("the Itinerary's icons (ADR 0082)", () => {
  it("every icon draws into a PDF", async () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(20);
    const icons = ICON_NAMES.map((name) => createElement(Icon, { key: name, name, size: 40 }));
    const pdf = await renderToBuffer(createElement(Document, null, createElement(Page, { size: "A4" }, createElement(View, { style: { flexDirection: "row", flexWrap: "wrap", gap: 12 } }, ...icons))));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    if (process.env.ICON_SAMPLE) await (await import("node:fs/promises")).writeFile(process.env.ICON_SAMPLE, pdf);
  });
});
