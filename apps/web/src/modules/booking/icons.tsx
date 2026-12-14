import { Circle, G, Path, Rect, Svg } from "@react-pdf/renderer";

/**
 * The small line icons of the client Itinerary (ADR 0082), drawn as vector shapes so they print sharp and need no font or image. The shapes are from
 * the Lucide set (ISC licence), on its 24 x 24 grid; one stroke colour, round ends.
 */
type Shape = { d: string } | { circle: readonly [number, number, number] } | { rect: readonly [number, number, number, number, number] };

const ICONS = {
  plane: [{ d: "M2 22h20" }, { d: "M6.36 17.4 4 17l-2-4 1.1-.55a2 2 0 0 1 1.8 0l.17.1a2 2 0 0 0 1.8 0L8 12 5 6l.9-.45a2 2 0 0 1 2.09.2l4.02 3a2 2 0 0 0 2.1.2l4.19-2.06a2.41 2.41 0 0 1 1.73-.17L21 7a1.4 1.4 0 0 1 .87 1.99l-.38.76c-.23.46-.6.84-1.07 1.08L7.58 17.2a2 2 0 0 1-1.22.18Z" }],
  mapPin: [{ d: "M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" }, { circle: [12, 10, 3] }],
  calendar: [{ rect: [3, 4, 18, 18, 2] }, { d: "M16 2v4" }, { d: "M8 2v4" }, { d: "M3 10h18" }],
  file: [{ d: "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" }, { d: "M14 2v6h6" }],
  heart: [{ d: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" }],
  user: [{ d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }, { circle: [12, 7, 4] }],
  users: [{ d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }, { circle: [9, 7, 4] }, { d: "M22 21v-2a4 4 0 0 0-3-3.87" }, { d: "M16 3.13a4 4 0 0 1 0 7.75" }],
  bed: [{ d: "M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8" }, { d: "M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" }, { d: "M12 4v6" }, { d: "M2 18h20" }],
  coffee: [{ d: "M10 2v2" }, { d: "M14 2v2" }, { d: "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" }, { d: "M6 2v2" }],
  car: [{ d: "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" }, { circle: [7, 17, 2] }, { d: "M9 17h6" }, { circle: [17, 17, 2] }],
  route: [{ circle: [6, 19, 3] }, { d: "M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" }, { circle: [18, 5, 3] }],
  map: [{ d: "M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z" }, { d: "M15 5.764v15" }, { d: "M9 3.236v15" }],
  dollar: [{ d: "M12 2v20" }, { d: "M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" }],
  info: [{ circle: [12, 12, 10] }, { d: "M12 16v-4" }, { d: "M12 8h.01" }],
  shield: [{ d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }],
  bookOpen: [{ d: "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" }, { d: "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" }],
  moon: [{ d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" }],
  circleX: [{ circle: [12, 12, 10] }, { d: "m15 9-6 6" }, { d: "m9 9 6 6" }],
  creditCard: [{ rect: [2, 5, 20, 14, 2] }, { d: "M2 10h20" }],
  check: [{ d: "M20 6 9 17l-5-5" }],
  x: [{ d: "M18 6 6 18" }, { d: "m6 6 12 12" }],
} satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export function Icon({ name, size = 10, color = "#9D3C56", width = 2 }: { name: IconName; size?: number; color?: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <G stroke={color} fill="none" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
        {(ICONS[name] as readonly Shape[]).map((shape, i) =>
          "d" in shape ? (
            <Path key={i} d={shape.d} />
          ) : "circle" in shape ? (
            <Circle key={i} cx={shape.circle[0]} cy={shape.circle[1]} r={shape.circle[2]} />
          ) : (
            <Rect key={i} x={shape.rect[0]} y={shape.rect[1]} width={shape.rect[2]} height={shape.rect[3]} rx={shape.rect[4]} ry={shape.rect[4]} />
          ),
        )}
      </G>
    </Svg>
  );
}
