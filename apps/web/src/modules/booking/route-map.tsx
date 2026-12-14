import { Circle, Ellipse, G, Line, Path, Rect, Svg, Text as SvgText } from "@react-pdf/renderer";
import type { RouteStop } from "./doc-context";

/**
 * The route drawn on a map of Sri Lanka for the client Itinerary (ADR 0082): the island's coast, the stops joined in order, a numbered dot for each
 * stay with its name and nights beside it. Drawn from the trip's own stops, so every tour gets its own map. Pure geometry here; the PDF shapes are below.
 */

/**
 * The island's coast as [latitude, longitude] rings: the main island, then the Jaffna and Mannar islands. Natural Earth 1:10m country boundaries
 * (public domain, naturalearthdata.com), thinned to about 0.3 km so the page stays light; clockwise from the north-east.
 */
export const SRI_LANKA_COAST: readonly (readonly (readonly [number, number])[])[] = [
 [
    [7.092, 81.876], [7.02, 81.89], [6.98, 81.885], [6.821, 81.839], [6.765, 81.832], [6.708, 81.808], [6.664, 81.78], [6.639, 81.787], [6.61, 81.776],
    [6.462, 81.681], [6.431, 81.65], [6.39, 81.592], [6.371, 81.548], [6.225, 81.362], [6.205, 81.325], [6.163, 81.204], [6.178, 81.203],
    [6.184, 81.195], [6.182, 81.188], [6.15, 81.176], [6.12, 81.113], [6.071, 80.903], [6.061, 80.877], [6.04, 80.862], [6.045, 80.835],
    [6.035, 80.809], [5.978, 80.732], [5.958, 80.714], [5.958, 80.656], [5.927, 80.605], [5.924, 80.591], [5.944, 80.54], [5.937, 80.482],
    [5.941, 80.465], [5.971, 80.444], [5.961, 80.427], [5.96, 80.412], [5.965, 80.379], [5.978, 80.358], [5.971, 80.341], [5.985, 80.327],
    [6.009, 80.248], [6.034, 80.211], [6.026, 80.204], [6.136, 80.094], [6.149, 80.093], [6.169, 80.078], [6.266, 80.032], [6.292, 80.031],
    [6.315, 80.021], [6.361, 80.012], [6.394, 79.994], [6.458, 79.978], [6.472, 79.964], [6.478, 79.965], [6.479, 79.978], [6.535, 79.97],
    [6.807, 79.863], [6.89, 79.848], [6.962, 79.848], [6.989, 79.859], [7.012, 79.862], [7.181, 79.814], [7.206, 79.82], [7.19, 79.82],
    [7.123, 79.848], [7.123, 79.854], [7.133, 79.856], [7.137, 79.862], [7.167, 79.862], [7.192, 79.854], [7.198, 79.836], [7.21, 79.826],
    [7.233, 79.834], [7.59, 79.785], [7.603, 79.779], [7.608, 79.786], [7.603, 79.793], [7.659, 79.802], [7.688, 79.789], [7.743, 79.786],
    [7.868, 79.76], [7.893, 79.748], [7.945, 79.738], [7.986, 79.722], [8.098, 79.697], [8.13, 79.697], [8.123, 79.704], [8.142, 79.707],
    [8.219, 79.697], [8.23, 79.713], [8.25, 79.729], [8.304, 79.749], [8.35, 79.779], [8.281, 79.744], [8.264, 79.757], [8.26, 79.779],
    [8.213, 79.759], [8.206, 79.746], [8.164, 79.744], [8.111, 79.728], [8.081, 79.73], [8.055, 79.752], [8.013, 79.732], [7.99, 79.764],
    [7.987, 79.81], [8.003, 79.834], [8.04, 79.819], [8.062, 79.796], [8.073, 79.793], [8.137, 79.827], [8.148, 79.826], [8.171, 79.813],
    [8.213, 79.813], [8.229, 79.805], [8.278, 79.827], [8.341, 79.839], [8.438, 79.848], [8.461, 79.866], [8.518, 79.868], [8.538, 79.874],
    [8.576, 79.917], [8.642, 79.942], [8.74, 79.951], [8.802, 79.926], [8.884, 79.93], [8.92, 79.925], [8.939, 79.916], [8.949, 79.947],
    [9.001, 80.005], [9.026, 80.048], [9.076, 80.067], [9.11, 80.073], [9.193, 80.106], [9.234, 80.116], [9.3, 80.118], [9.306, 80.116],
    [9.323, 80.077], [9.333, 80.066], [9.392, 80.053], [9.404, 80.065], [9.415, 80.087], [9.43, 80.141], [9.459, 80.163], [9.468, 80.177],
    [9.473, 80.197], [9.506, 80.176], [9.521, 80.161], [9.578, 80.068], [9.596, 80.053], [9.595, 80.085], [9.583, 80.116], [9.549, 80.176],
    [9.534, 80.233], [9.504, 80.272], [9.493, 80.278], [9.487, 80.266], [9.473, 80.272], [9.467, 80.266], [9.453, 80.287], [9.465, 80.336],
    [9.5, 80.427], [9.483, 80.504], [9.455, 80.567], [9.446, 80.615], [9.492, 80.547], [9.51, 80.496], [9.528, 80.471], [9.528, 80.444],
    [9.518, 80.429], [9.527, 80.416], [9.53, 80.369], [9.591, 80.298], [9.611, 80.267], [9.649, 80.186], [9.649, 80.174], [9.624, 80.176],
    [9.599, 80.2], [9.586, 80.194], [9.584, 80.186], [9.603, 80.153], [9.636, 80.115], [9.645, 80.094], [9.604, 80.136], [9.608, 80.111],
    [9.645, 80.039], [9.675, 80.001], [9.693, 79.959], [9.686, 79.958], [9.693, 79.947], [9.727, 79.937], [9.768, 79.91], [9.779, 79.931],
    [9.815, 79.971], [9.823, 79.988], [9.816, 80.067], [9.819, 80.122], [9.806, 80.128], [9.777, 80.13], [9.767, 80.171], [9.756, 80.18],
    [9.761, 80.211], [9.754, 80.222], [9.629, 80.339], [9.61, 80.37], [9.576, 80.444], [9.583, 80.444], [9.602, 80.408], [9.673, 80.32],
    [9.755, 80.248], [9.775, 80.211], [9.788, 80.154], [9.799, 80.139], [9.814, 80.137], [9.823, 80.158], [9.83, 80.227], [9.826, 80.247],
    [9.816, 80.261], [9.784, 80.27], [9.77, 80.279], [9.617, 80.41], [9.581, 80.468], [9.36, 80.744], [9.295, 80.799], [9.289, 80.787],
    [9.308, 80.762], [9.309, 80.737], [9.298, 80.742], [9.251, 80.794], [9.239, 80.814], [9.263, 80.801], [9.272, 80.804], [9.275, 80.817],
    [9.27, 80.824], [9.239, 80.834], [9.145, 80.882], [9.156, 80.853], [9.156, 80.84], [9.142, 80.834], [9.135, 80.859], [9.126, 80.873],
    [9.104, 80.875], [9.104, 80.882], [9.117, 80.896], [9.062, 80.916], [9.033, 80.935], [9.018, 80.958], [9.004, 80.954], [9.001, 80.944],
    [9.021, 80.931], [9.041, 80.875], [8.992, 80.923], [8.973, 80.923], [8.965, 80.935], [8.944, 80.915], [8.932, 80.931], [8.933, 80.948],
    [8.946, 80.961], [8.98, 80.979], [8.937, 81.015], [8.882, 81.047], [8.869, 81.06], [8.863, 81.078], [8.852, 81.093], [8.8, 81.114],
    [8.788, 81.125], [8.777, 81.15], [8.751, 81.162], [8.699, 81.177], [8.712, 81.182], [8.706, 81.198], [8.696, 81.195], [8.651, 81.232],
    [8.633, 81.232], [8.61, 81.204], [8.617, 81.225], [8.57, 81.247], [8.546, 81.25], [8.542, 81.225], [8.558, 81.23], [8.571, 81.223],
    [8.573, 81.212], [8.555, 81.204], [8.523, 81.218], [8.507, 81.211], [8.531, 81.177], [8.535, 81.159], [8.528, 81.142], [8.51, 81.129],
    [8.501, 81.134], [8.504, 81.149], [8.521, 81.17], [8.472, 81.213], [8.466, 81.235], [8.467, 81.281], [8.477, 81.297], [8.5, 81.286],
    [8.515, 81.323], [8.515, 81.334], [8.508, 81.346], [8.482, 81.366], [8.391, 81.388], [8.364, 81.389], [8.373, 81.377], [8.399, 81.363],
    [8.405, 81.352], [8.362, 81.357], [8.35, 81.362], [8.339, 81.399], [8.128, 81.448], [8.103, 81.43], [8.192, 81.404], [8.192, 81.396],
    [8.137, 81.396], [8.13, 81.408], [8.106, 81.418], [8.093, 81.436], [8.095, 81.452], [8.116, 81.458], [8.116, 81.464], [8.101, 81.472],
    [8.065, 81.481], [8.028, 81.507], [7.999, 81.52], [8.014, 81.534], [8.004, 81.538], [7.999, 81.534], [7.986, 81.54], [7.999, 81.561],
    [7.987, 81.566], [7.958, 81.561], [7.945, 81.568], [7.929, 81.588], [7.917, 81.595], [7.911, 81.582], [7.889, 81.576], [7.855, 81.588],
    [7.832, 81.608], [7.836, 81.636], [7.798, 81.654], [7.753, 81.697], [7.731, 81.711], [7.712, 81.713], [7.705, 81.691], [7.754, 81.643],
    [7.76, 81.626], [7.759, 81.613], [7.748, 81.603], [7.726, 81.595], [7.719, 81.619], [7.723, 81.629], [7.733, 81.636], [7.723, 81.659],
    [7.716, 81.665], [7.705, 81.664], [7.669, 81.701], [7.651, 81.712], [7.639, 81.705], [7.623, 81.712], [7.63, 81.718], [7.644, 81.714],
    [7.623, 81.749], [7.568, 81.773], [7.541, 81.766], [7.524, 81.773], [7.505, 81.758], [7.472, 81.78], [7.465, 81.769], [7.457, 81.771],
    [7.455, 81.779], [7.466, 81.787], [7.466, 81.793], [7.41, 81.801], [7.41, 81.808], [7.439, 81.811], [7.459, 81.821], [7.473, 81.819],
    [7.474, 81.826], [7.466, 81.835], [7.436, 81.84], [7.412, 81.856], [7.327, 81.881],
 ],
 [
    [7.66, 81.739], [7.699, 81.725], [7.728, 81.73], [7.74, 81.725], [7.727, 81.738], [7.655, 81.771], [7.599, 81.806], [7.511, 81.823],
    [7.491, 81.823], [7.479, 81.808], [7.497, 81.787], [7.593, 81.787], [7.603, 81.776],
 ],
 [
    [9.076, 79.714], [9.08, 79.703], [9.09, 79.698], [9.099, 79.701], [9.104, 79.714], [9.104, 79.759], [9.077, 79.842], [9.054, 79.882],
    [9.021, 79.917], [9.041, 79.854], [8.989, 79.901], [8.973, 79.91], [8.976, 79.886], [9.049, 79.8], [9.067, 79.759],
 ],
 [
    [9.617, 79.896], [9.629, 79.88], [9.652, 79.865], [9.699, 79.841], [9.717, 79.852], [9.756, 79.861], [9.761, 79.882], [9.757, 79.894],
    [9.724, 79.888], [9.688, 79.895], [9.679, 79.903], [9.679, 79.926], [9.655, 79.934], [9.634, 79.973], [9.624, 79.978], [9.617, 79.971],
    [9.617, 79.958], [9.629, 79.927], [9.619, 79.909],
 ],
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
const ROUTE = "#8f1730";
const INK = "#1b1b1f";
const SEA = "#e3eef3";
const SEA_EDGE = "#b7cdd9";
const LAND = "#f4ecd9";
const COAST = "#b09c74";
const HILL = "#b9a56f";

/** Room above the island for the tallest pin, so a stop in the far north is never cut off. */
const PIN_TOP = 24;

/** The central highlands, as [latitude, longitude, half-width in degrees of longitude, half-height in degrees of latitude]: shaded softly so the middle of the island is not flat. */
const HILLS: readonly (readonly [number, number, number, number])[] = [
  [7.38, 80.75, 0.26, 0.24],
  [7.02, 80.68, 0.3, 0.28],
  [6.83, 80.86, 0.3, 0.2],
  [6.86, 80.46, 0.14, 0.13],
];

const f = (n: number): string => n.toFixed(1);

const outlinePath = (height: number): string =>
  SRI_LANKA_COAST.map((ring) =>
    ring
      .map(([lat, lng], i) => {
        const { x, y } = project(lat, lng, height);
        return `${i === 0 ? "M" : "L"}${f(x)} ${f(y)}`;
      })
      .join(" ") + " Z",
  ).join(" ");

/**
 * A smooth line through the points in order (Catmull-Rom as cubic curves), so the route bends like a road and not like a ruler. Two points are
 * joined straight; fewer give nothing. It passes through every point.
 */
export function smoothPath(points: readonly { x: number; y: number }[]): string {
  const p = points;
  if (p.length < 2) return "";
  let d = `M${f(p[0]!.x)} ${f(p[0]!.y)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i]!;
    const p1 = p[i]!;
    const p2 = p[i + 1]!;
    const p3 = p[i + 2] ?? p2;
    d += ` C${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return d;
}

/** A map pin whose tip is at (0, 0) and whose round head is about 15 points above it. */
const PIN = "M0 0 C-3 -6 -8 -9 -8 -15 C-8 -19.5 -4.5 -23 0 -23 C4.5 -23 8 -19.5 8 -15 C8 -9 3 -6 0 0 Z";

/**
 * The map as a PDF graphic. `height` is the island's height in points; the graphic is wider than the island to leave room for the names on either side.
 * Renders nothing when the route has fewer than two points.
 */
export function RouteMap({ route, height = 300, sideRoom = 120 }: { route: readonly RouteStop[]; height?: number; sideRoom?: number }) {
  if (route.length < 2) return null;
  const island = mapSize(height);
  const scale = height / LAT_SPAN;
  const points = plot(route, height);
  const labels = layoutLabels(points, height);
  const width = island.width + sideRoom * 2;
  const dx = sideRoom;
  const total = height + PIN_TOP;
  return (
    <Svg width={width} height={total} viewBox={`0 0 ${width} ${total}`}>
      <Rect x={0.5} y={0.5} width={width - 1} height={total - 1} rx={6} ry={6} fill={SEA} stroke={SEA_EDGE} strokeWidth={1} />
      <SvgText x={10} y={16} style={{ fontSize: 8, fontFamily: "Helvetica-Bold", letterSpacing: 1.5 }} fill={ROUTE}>
        YOUR ROUTE
      </SvgText>
      <G transform={`translate(${dx} ${PIN_TOP})`}>
        <Path d={outlinePath(height)} fill={LAND} stroke={COAST} strokeWidth={1} />
        {HILLS.map(([lat, lng, rx, ry], i) => {
          const c = project(lat, lng, height);
          return (
            <G key={i}>
              <Ellipse cx={c.x} cy={c.y} rx={rx * COS * scale} ry={ry * scale} fill={HILL} fillOpacity={0.22} />
              <Ellipse cx={c.x} cy={c.y} rx={rx * COS * scale * 0.6} ry={ry * scale * 0.6} fill={HILL} fillOpacity={0.28} />
            </G>
          );
        })}
        <Path d={smoothPath(points)} fill="none" stroke={ROUTE} strokeWidth={1.6} strokeDasharray="5 2.5" />
        {labels.map(({ stop, side, y }) => {
          const lx = side === "left" ? -12 : island.width + 12;
          return (
            <G key={stop.name}>
              <Line x1={stop.x} y1={stop.y} x2={lx} y2={y} stroke={SEA_EDGE} strokeWidth={0.7} />
              <SvgText x={side === "left" ? lx - 3 : lx + 3} y={y - 1} style={{ fontSize: 8, fontFamily: "Helvetica-Bold" }} fill={INK} textAnchor={side === "left" ? "end" : "start"}>
                {stop.name}
              </SvgText>
              <SvgText x={side === "left" ? lx - 3 : lx + 3} y={y + 8} style={{ fontSize: 7, fontFamily: "Helvetica" }} fill="#6b6b76" textAnchor={side === "left" ? "end" : "start"}>
                {stop.nights ? `${stop.nights} night${stop.nights === 1 ? "" : "s"}` : "Start and finish"}
              </SvgText>
            </G>
          );
        })}
        {points.map((p, i) => (
          <G key={i} transform={`translate(${f(p.x)} ${f(p.y)})`}>
            <Path d={PIN} fill={p.kind === "AIRPORT" ? "#ffffff" : STROKE} stroke={STROKE} strokeWidth={1.4} />
            {p.kind === "AIRPORT" ? (
              <Circle cx={0} cy={-15} r={3.4} fill={STROKE} />
            ) : (
              <SvgText x={0} y={-12.2} style={{ fontSize: 8, fontFamily: "Helvetica-Bold" }} fill="#ffffff" textAnchor="middle">
                {String(p.number)}
              </SvgText>
            )}
          </G>
        ))}
      </G>
    </Svg>
  );
}
