import { Circle, G, Line, Path, Svg, Text as SvgText } from "@react-pdf/renderer";
import type { RouteStop } from "./doc-context";

/**
 * The route drawn on a map of Sri Lanka for the client Itinerary (ADR 0082): the island's outline, the stops joined in order, a numbered dot for each
 * stay with its name and nights beside it. Drawn from the trip's own stops, so every tour gets its own map. Pure geometry here; the PDF shapes are below.
 */

/** The island's coast, clockwise from Point Pedro, as [latitude, longitude]: about forty points, enough for a recognisable outline at page size. */
export const SRI_LANKA_OUTLINE: readonly (readonly [number, number])[] = [
  [9.83, 80.23], [9.65, 80.45], [9.45, 80.55], [9.27, 80.81], [9.05, 80.95], [8.9, 81.0], [8.69, 81.19], [8.57, 81.24], [8.35, 81.3], [8.13, 81.43], [7.92, 81.56],
  [7.72, 81.7], [7.43, 81.83], [7.2, 81.86], [6.85, 81.86], [6.62, 81.75], [6.4, 81.6], [6.23, 81.31], [6.12, 81.12], [6.02, 80.8], [5.97, 80.69], [5.92, 80.59],
  [5.95, 80.46], [6.03, 80.22], [6.17, 80.1], [6.43, 80.0], [6.58, 79.96], [6.93, 79.84], [7.21, 79.84], [7.58, 79.79], [7.95, 79.78], [8.23, 79.72], [8.5, 79.9],
  [8.8, 79.92], [8.98, 79.9], [9.08, 79.72], [9.25, 79.95], [9.5, 80.1], [9.7, 79.9], [9.8, 80.04], [9.82, 80.15],
];

const LAT_MAX = 9.95;
const LNG_MIN = 79.45;
const LNG_SPAN = 2.55;
const LAT_SPAN = 4.15;
/** Longitude degrees are shorter than latitude degrees at this latitude. */
const COS = Math.cos((7.9 * Math.PI) / 180);

export type Plotted = RouteStop & { x: number; y: number; number: number | null };

/** The map's own size, in points, for a given height (the island is about 0.59 as wide as it is tall). */
export function mapSize(height: number): { width: number; height: number } {
  return { width: (height * LNG_SPAN * COS) / LAT_SPAN, height };
}

/** Place a point on a map of the given height, from the top-left of the island's box. */
export function project(lat: number, lng: number, height: number): { x: number; y: number } {
  const scale = height / LAT_SPAN;
  return { x: (lng - LNG_MIN) * COS * scale, y: (LAT_MAX - lat) * scale };
}

/** The route's stops with their positions; stays are numbered 1, 2, 3 in the order visited, airports have no number. */
export function plot(route: readonly RouteStop[], height: number): Plotted[] {
  let n = 0;
  return route.map((s) => ({ ...s, ...project(s.lat, s.lng, height), number: s.kind === "STAY" ? ++n : null }));
}

export type Label = { stop: Plotted; side: "left" | "right"; y: number };

/**
 * Where each name goes: stops in the west of the island read to the left, the others to the right, each side top to bottom with at least `gap` points
 * between two names so they never overlap. A place visited twice (the airport at both ends) is named once.
 */
export function layoutLabels(points: readonly Plotted[], height: number, gap = 24): Label[] {
  const seen = new Set<string>();
  const unique = points.filter((p) => (seen.has(p.name) ? false : (seen.add(p.name), true)));
  const midLng = project(0, 80.75, height).x; // x of the island's middle
  const out: Label[] = [];
  for (const side of ["left", "right"] as const) {
    const group = unique.filter((p) => (p.x < midLng) === (side === "left")).sort((a, b) => a.y - b.y);
    let floor = -Infinity;
    for (const stop of group) {
      const y = Math.max(stop.y, floor + gap);
      out.push({ stop, side, y });
      floor = y;
    }
  }
  return out;
}

const STROKE = "#C41E3A";
const INK = "#1b1b1f";
const LAND = "#f6e7ea";
const COAST = "#c9a3ac";

const outlinePath = (height: number): string =>
  SRI_LANKA_OUTLINE.map(([lat, lng], i) => {
    const { x, y } = project(lat, lng, height);
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ") + " Z";

/**
 * The map as a PDF graphic. `height` is the island's height in points; the graphic is wider than the island to leave room for the names on either side.
 * Renders nothing when the route has fewer than two points.
 */
export function RouteMap({ route, height = 300, sideRoom = 120 }: { route: readonly RouteStop[]; height?: number; sideRoom?: number }) {
  if (route.length < 2) return null;
  const island = mapSize(height);
  const points = plot(route, height);
  const labels = layoutLabels(points, height);
  const width = island.width + sideRoom * 2;
  const dx = sideRoom;
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${(p.x + dx).toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <G transform={`translate(${dx} 0)`}>
        <Path d={outlinePath(height)} fill={LAND} stroke={COAST} strokeWidth={1} />
      </G>
      <Path d={line} fill="none" stroke={STROKE} strokeWidth={1.4} strokeDasharray="4 3" />
      {labels.map(({ stop, side, y }) => {
        const px = stop.x + dx;
        const lx = side === "left" ? dx - 12 : dx + island.width + 12;
        return (
          <G key={stop.name}>
            <Line x1={px} y1={stop.y} x2={lx} y2={y} stroke={COAST} strokeWidth={0.6} />
            <SvgText x={side === "left" ? lx - 3 : lx + 3} y={y - 1} style={{ fontSize: 8, fontFamily: "Helvetica-Bold" }} fill={INK} textAnchor={side === "left" ? "end" : "start"}>
              {stop.name}
            </SvgText>
            {stop.nights ? (
              <SvgText x={side === "left" ? lx - 3 : lx + 3} y={y + 8} style={{ fontSize: 7, fontFamily: "Helvetica" }} fill="#6b6b76" textAnchor={side === "left" ? "end" : "start"}>
                {`${stop.nights} night${stop.nights === 1 ? "" : "s"}`}
              </SvgText>
            ) : null}
          </G>
        );
      })}
      {points.map((p, i) =>
        p.kind === "AIRPORT" ? (
          <Circle key={`a${i}`} cx={p.x + dx} cy={p.y} r={4.5} fill="#ffffff" stroke={STROKE} strokeWidth={1.6} />
        ) : (
          <G key={`s${i}`}>
            <Circle cx={p.x + dx} cy={p.y} r={6.5} fill={STROKE} />
            <SvgText x={p.x + dx} y={p.y + 2.6} style={{ fontSize: 7.5, fontFamily: "Helvetica-Bold" }} fill="#ffffff" textAnchor="middle">
              {String(p.number)}
            </SvgText>
          </G>
        ),
      )}
    </Svg>
  );
}
