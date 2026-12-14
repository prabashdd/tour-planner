import { asc, eq, inArray } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import * as t from "./schema";
import { websiteLink } from "./website";

/**
 * What the booking module needs to know about rooms, vehicles and drivers when it re-checks availability at conversion (FR-11.2).
 * Read-only views of master data: bookings themselves are held in the booking module.
 */

export type RoomUnitInfo = { roomId: number; roomName: string; propertyName: string; /** How many of this room type the hotel has; null when not entered. */ unitCount: number | null };

export async function roomUnits(roomIds: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, RoomUnitInfo>> {
  const ids = [...new Set(roomIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ roomId: t.propertyRoom.id, roomName: t.propertyRoom.name, unitCount: t.propertyRoom.unitCount, propertyName: t.property.name })
    .from(t.propertyRoom)
    .innerJoin(t.property, eq(t.property.id, t.propertyRoom.propertyId))
    .where(inArray(t.propertyRoom.id, ids));
  return new Map(rows.map((r) => [r.roomId, { roomId: r.roomId, roomName: r.roomName, propertyName: r.propertyName, unitCount: r.unitCount ?? null }]));
}

export type FleetCandidate = {
  id: number;
  registrationNo: string;
  typeId: number;
  typeName: string;
  seats: number;
  active: boolean;
  /** The vehicle's usual driver, if one is set. */
  driverId: number | null;
  insuranceExpiry: string | null;
  revenueLicenseExpiry: string | null;
};

/** The whole fleet (active or not), oldest registration first within a type; the caller decides who is free. */
export async function fleetForBooking(db: DbOrTx = getDb()): Promise<FleetCandidate[]> {
  const rows = await db
    .select({ v: t.vehicle, typeName: t.vehicleType.name })
    .from(t.vehicle)
    .innerJoin(t.vehicleType, eq(t.vehicleType.id, t.vehicle.typeId))
    .orderBy(asc(t.vehicleType.sort), asc(t.vehicle.registrationNo));
  return rows.map(({ v, typeName }) => ({
    id: v.id,
    registrationNo: v.registrationNo,
    typeId: v.typeId,
    typeName,
    seats: v.seatingCapacity,
    active: v.active,
    driverId: v.driverId,
    insuranceExpiry: v.insuranceExpiry,
    revenueLicenseExpiry: v.revenueLicenseExpiry,
  }));
}

export type DriverCandidate = { id: number; name: string; phone: string | null; active: boolean };

/** Drivers (not assistants), for the booking to assign. */
export async function driversForBooking(db: DbOrTx = getDb()): Promise<DriverCandidate[]> {
  const rows = await db.select().from(t.driver).where(eq(t.driver.role, "DRIVER")).orderBy(asc(t.driver.name));
  return rows.map((d) => ({ id: d.id, name: d.name, phone: d.phone, active: d.active }));
}

/** The vehicle type a quotation priced, found by the name the quotation snapshot kept. */
export async function vehicleTypeByName(name: string, db: DbOrTx = getDb()): Promise<{ id: number; name: string } | null> {
  const [row] = await db.select({ id: t.vehicleType.id, name: t.vehicleType.name }).from(t.vehicleType).where(eq(t.vehicleType.name, name)).limit(1);
  return row ?? null;
}

export type HotelContact = { id: number; name: string; destination: string; address: string | null; phone: string | null; website: string | null; checkInTime: string | null; checkOutTime: string | null };

/** How to reach a hotel, for the vouchers (a hotel's phone and website are business data, not personal). */
export async function hotelContacts(propertyIds: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, HotelContact>> {
  const ids = [...new Set(propertyIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ p: t.property, destination: t.destination.name })
    .from(t.property)
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .where(inArray(t.property.id, ids));
  return new Map(rows.map(({ p, destination }) => [p.id, { id: p.id, name: p.name, destination, address: p.address, phone: p.phone, website: p.website, checkInTime: p.checkInTime, checkOutTime: p.checkOutTime }]));
}

/** A hotel's website as an absolute link, or null when it has none (the Agent's "Hotel website" button). */
export async function hotelWebsiteLink(propertyId: number, db: DbOrTx = getDb()): Promise<string | null> {
  const [row] = await db.select({ website: t.property.website }).from(t.property).where(eq(t.property.id, propertyId)).limit(1);
  return websiteLink(row?.website);
}

/** The websites of several hotels in one query, as absolute links; a hotel with no usable website is left out (the "Hotel website" buttons of a list). */
export async function hotelWebsiteLinks(propertyIds: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, string>> {
  const ids = [...new Set(propertyIds)];
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: t.property.id, website: t.property.website }).from(t.property).where(inArray(t.property.id, ids));
  const links = new Map<number, string>();
  for (const r of rows) {
    const link = websiteLink(r.website);
    if (link) links.set(r.id, link);
  }
  return links;
}

/** The names of destinations, to match a day's place to its destination (the pictures of the Itinerary). */
export async function destinationNames(ids: readonly number[], db: DbOrTx = getDb()): Promise<{ id: number; name: string }[]> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return [];
  return db.select({ id: t.destination.id, name: t.destination.name }).from(t.destination).where(inArray(t.destination.id, wanted));
}

/** Where destinations are on the map (degrees), by name, for the route drawn on the client Itinerary (ADR 0082). A destination without a position is left out. */
export async function destinationCoordinates(names: readonly string[], db: DbOrTx = getDb()): Promise<Map<string, { lat: number; lng: number }>> {
  const wanted = [...new Set(names)];
  if (wanted.length === 0) return new Map();
  const rows = await db.select({ name: t.destination.name, lat: t.destination.latitude, lng: t.destination.longitude }).from(t.destination).where(inArray(t.destination.name, wanted));
  return new Map(rows.flatMap((r) => (r.lat !== null && r.lng !== null ? [[r.name, { lat: Number(r.lat), lng: Number(r.lng) }] as const] : [])));
}

export type PlaceName = { id: number; name: string; destination: string };

/** An attraction's name and where it is, for the "photos and map" link in the Itinerary. */
export async function attractionPlaces(attractionIds: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, PlaceName>> {
  const ids = [...new Set(attractionIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: t.attraction.id, name: t.attraction.name, destination: t.destination.name })
    .from(t.attraction)
    .innerJoin(t.destination, eq(t.destination.id, t.attraction.destinationId))
    .where(inArray(t.attraction.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

