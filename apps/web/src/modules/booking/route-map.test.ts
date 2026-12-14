import { Document, Page, renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import type { RouteStop } from "./doc-context";
import { layoutLabels, mapSize, plot, project, RouteMap, smoothPath, SRI_LANKA_COAST } from "./route-map";

const route: RouteStop[] = [
  { name: "Airport (BIA)", nights: null, lat: 7.18, lng: 79.88, kind: "AIRPORT" },
  { name: "Kandy", nights: 2, lat: 7.29, lng: 80.63, kind: "STAY" },
  { name: "Nuwara Eliya", nights: 1, lat: 6.97, lng: 80.77, kind: "STAY" },
  { name: "Ella", nights: 2, lat: 6.87, lng: 81.05, kind: "STAY" },
  { name: "Mirissa", nights: 2, lat: 5.95, lng: 80.46, kind: "STAY" },
  { name: "Airport (BIA)", nights: null, lat: 7.18, lng: 79.88, kind: "AIRPORT" },
];

describe("the route map of the Itinerary (ADR 0082)", () => {
  it("keeps the whole island, and every stop, inside the map", () => {
    const { width, height } = mapSize(300);
    for (const [lat, lng] of SRI_LANKA_COAST.flat()) {
      const { x, y } = project(lat, lng, 300);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(height);
    }
    for (const p of plot(route, 300)) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(width);
    }
  });

  it("numbers the stays in the order visited and leaves the airport without a number", () => {
    expect(plot(route, 300).map((p) => p.number)).toEqual([null, 1, 2, 3, 4, null]);
  });

  it("names each place once, with at least a line of room between two names on a side", () => {
    const labels = layoutLabels(plot(route, 300), 300);
    expect(labels.map((l) => l.stop.name).sort()).toEqual(["Airport (BIA)", "Ella", "Kandy", "Mirissa", "Nuwara Eliya"]);
    for (const side of ["left", "right"] as const) {
      const ys = labels.filter((l) => l.side === side).map((l) => l.y).sort((a, b) => a - b);
      ys.slice(1).forEach((y, i) => expect(y - ys[i]!).toBeGreaterThanOrEqual(24));
    }
    expect(labels.find((l) => l.stop.name === "Ella")!.side).toBe("right"); // the east reads to the right
    expect(labels.find((l) => l.stop.name === "Mirissa")!.side).toBe("left");
  });

  it("draws the route as one smooth line through every stop, in order", () => {
    const pts = plot(route, 300);
    const d = smoothPath(pts);
    expect(d.startsWith(`M${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`)).toBe(true);
    expect(d.match(/ C/g)).toHaveLength(pts.length - 1);
    expect(d.endsWith(`${pts.at(-1)!.x.toFixed(1)} ${pts.at(-1)!.y.toFixed(1)}`)).toBe(true);
    expect(smoothPath(pts.slice(0, 2))).toMatch(/^M[\d. -]+ C/); // two points still join
    expect(smoothPath(pts.slice(0, 1))).toBe("");
  });

  it("draws nothing for a route of fewer than two points, and a PDF otherwise", async () => {
    expect(RouteMap({ route: route.slice(0, 1) })).toBeNull();
    const pdf = await renderToBuffer(createElement(Document, null, createElement(Page, { size: "A4" }, createElement(RouteMap, { route }))));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    if (process.env.ROUTE_SAMPLE) await (await import("node:fs/promises")).writeFile(process.env.ROUTE_SAMPLE, pdf);
  });
});
