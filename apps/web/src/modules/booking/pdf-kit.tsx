import { Image, Link, StyleSheet, Text, View } from "@react-pdf/renderer";
import { LOGO_WHITE } from "./logo";

/**
 * The building blocks shared by the booking documents: the red band with the white logo, the footer, labelled values and links (ADR 0013).
 * Helvetica is used because the portal's Plus Jakarta Sans is a variable font, which the PDF tool cannot embed; keep to the characters Helvetica has
 * (no arrows or symbols: write "to").
 */

export const BRAND = "#C41E3A";
export const INK = "#1b1b1f";
export const MUTED = "#6b6b76";
export const LINE = "#e3e3e8";
export const SOFT = "#f4f4f6";

export const kit = StyleSheet.create({
  // No line height on the page: the tool reads it as points of the page font and large headings would overlap the line below.
  // paddingTop leaves room on continuation pages; the band on a first page pulls itself up over it.
  page: { paddingTop: 24, paddingBottom: 54, fontFamily: "Helvetica", fontSize: 9.5, color: INK },
  band: { backgroundColor: BRAND, paddingHorizontal: 36, paddingVertical: 16, marginTop: -24, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { width: 96, height: 67 },
  bandRight: { color: "#ffffff", textAlign: "right" },
  bandTitle: { fontSize: 20, fontFamily: "Helvetica-Bold", color: "#ffffff", lineHeight: 1.15, marginBottom: 3 },
  bandSmall: { fontSize: 9, color: "#ffffff", marginTop: 2 },
  body: { paddingHorizontal: 36, paddingTop: 18 },
  eyebrow: { fontSize: 8, letterSpacing: 1.6, color: BRAND, textTransform: "uppercase", fontFamily: "Helvetica-Bold", marginBottom: 4 },
  h1: { fontSize: 22, fontFamily: "Helvetica-Bold", lineHeight: 1.15 },
  h2: { fontSize: 13, fontFamily: "Helvetica-Bold", lineHeight: 1.2 },
  muted: { color: MUTED },
  small: { fontSize: 8.5, color: MUTED },
  strong: { fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row" },
  card: { borderWidth: 0.5, borderColor: LINE, padding: 9 },
  label: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, fontFamily: "Helvetica-Bold", marginBottom: 1.5 },
  rule: { borderTopWidth: 0.5, borderTopColor: LINE },
  link: { color: BRAND, textDecoration: "underline" },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 6, fontSize: 7.5, color: MUTED, flexDirection: "row", justifyContent: "space-between" },
});

/** The red letterhead band: logo on the left, what the document is on the right. */
export function Band({ title, lines }: { title: string; lines: string[] }) {
  return (
    <View style={kit.band}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt attribute */}
      <Image src={LOGO_WHITE.src} style={kit.logo} />
      <View style={kit.bandRight}>
        <Text style={kit.bandTitle}>{title}</Text>
        {lines.map((l) => (
          <Text key={l} style={kit.bandSmall}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function Footer({ company, note }: { company: string; note: string }) {
  return (
    <View style={kit.footer} fixed>
      <Text>{note || company}</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

/** A small caption above a value; renders nothing when there is no value. */
export function Field({ label, children, width }: { label: string; children?: React.ReactNode; width?: number | string }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <View style={{ marginTop: 3, marginBottom: 7, width }}>
      <Text style={kit.label}>{label}</Text>
      <Text>{children}</Text>
    </View>
  );
}

export function Anchor({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link src={href} style={kit.link}>
      {children}
    </Link>
  );
}

/** A day-month-year date as people write it: "10 Jan 2027". */
export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function weekdayDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
