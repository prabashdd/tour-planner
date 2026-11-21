import { asc, eq, inArray } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import * as t from "./schema";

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
