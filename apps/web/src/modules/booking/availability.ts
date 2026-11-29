/**
 * The availability re-check at conversion (FR-11.2), as pure functions over what the booking module and master data know.
 * It knows only this system's own bookings (there is no feed from the hotels): it stops our own units, vehicles and drivers being sold
 * twice, and says so on screen; a hotel's real availability is still confirmed with the hotel (ADR 0012).
 */

export type RoomHold = { propertyId: number; roomId: number; checkIn: string; checkOut: string; rooms: number };

export type OtherReservation = { id: number; reference: string; vehicleId: number | null; driverId: number | null; startDate: string; endDate: string; holds: RoomHold[] };

export type FleetVehicle = { id: number; registrationNo: string; typeId: number; typeName: string; seats: number; active: boolean; /** The vehicle's usual driver (Master data > Vehicles); a starting point when choosing the driver, never a rule. */ driverId?: number | null; insuranceExpiry: string | null; revenueLicenseExpiry: string | null };
export type FleetDriver = { id: number; name: string; phone: string | null; active: boolean };
export type RoomUnit = { roomName: string; propertyName: string; unitCount: number | null };

export type ClashKind = "ROOM" | "VEHICLE" | "DRIVER";
export type Clash = {
  /** "room:<propertyId>:<roomId>:<checkIn>", "vehicle" or "driver": what an override is recorded against. */
  key: string;
  kind: ClashKind;
  message: string;
  /** Accepted by a Manager or Head Office, with the reason. */
  override: { reason: string; by: string; at: Date } | null;
};

export type AvailabilityInput = {
  mine: { id: number; startDate: string; endDate: string; vehicleId: number | null; driverId: number | null; holds: RoomHold[]; seatsNeeded: number | null };
  others: readonly OtherReservation[];
  roomUnits: ReadonlyMap<number, RoomUnit>;
  fleet: readonly FleetVehicle[];
  drivers: readonly FleetDriver[];
  overrides: ReadonlyMap<string, { reason: string; by: string; at: Date }>;
};

export type Availability = {
  clashes: Clash[];
  /** Vehicles that can be assigned: active, seats enough, free on the trip's dates. `problem` says when its papers do not cover the trip (choosing it then raises a clash to accept). Papers that are in order come first. */
  freeVehicles: (FleetVehicle & { problem: string | null })[];
  freeDrivers: FleetDriver[];
};

const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => aStart <= bEnd && bStart <= aEnd;

function nightsOf(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  let t = Date.UTC(Number(checkIn.slice(0, 4)), Number(checkIn.slice(5, 7)) - 1, Number(checkIn.slice(8, 10)));
  const end = Date.UTC(Number(checkOut.slice(0, 4)), Number(checkOut.slice(5, 7)) - 1, Number(checkOut.slice(8, 10)));
  while (t < end && out.length < 400) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86_400_000;
  }
  return out;
}

const day = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m! - 1]}`;
};

const dayYear = (iso: string) => `${day(iso)} ${iso.slice(0, 4)}`;

/** Why a vehicle's papers do not cover the trip, or null when they do. */
export function documentProblem(v: Pick<FleetVehicle, "insuranceExpiry" | "revenueLicenseExpiry">, tripEnd: string): string | null {
  if (v.insuranceExpiry && v.insuranceExpiry < tripEnd) return `its insurance expires on ${dayYear(v.insuranceExpiry)}, before the trip ends`;
  if (v.revenueLicenseExpiry && v.revenueLicenseExpiry < tripEnd) return `its revenue licence expires on ${dayYear(v.revenueLicenseExpiry)}, before the trip ends`;
  return null;
}

export function checkAvailability(input: AvailabilityInput): Availability {
  const { mine, others, overrides } = input;
  const clashes: Clash[] = [];
  const push = (key: string, kind: ClashKind, message: string) => clashes.push({ key, kind, message, override: overrides.get(key) ?? null });

  // Rooms: night by night, the rooms other active bookings hold of the same room type, against the units the hotel has.
  for (const hold of mine.holds) {
    const unit = input.roomUnits.get(hold.roomId);
    if (!unit || unit.unitCount === null || unit.unitCount <= 0) continue; // unknown: nothing to compare with
    const short: string[] = [];
    for (const night of nightsOf(hold.checkIn, hold.checkOut)) {
      let used = 0;
      for (const other of others) for (const h of other.holds) if (h.roomId === hold.roomId && h.checkIn <= night && night < h.checkOut) used += h.rooms;
      if (used + hold.rooms > unit.unitCount) short.push(night);
    }
    if (short.length) {
      const when = short.length === 1 ? day(short[0]!) : `${short.length} nights from ${day(short[0]!)}`;
      push(`room:${hold.propertyId}:${hold.roomId}:${hold.checkIn}`, "ROOM", `${unit.propertyName}, ${unit.roomName}: ${hold.rooms} room${hold.rooms === 1 ? "" : "s"} needed, but other bookings already hold the hotel's ${unit.unitCount} on ${when}.`);
    }
  }

  const busyVehicle = (vehicleId: number) => others.find((o) => o.vehicleId === vehicleId && overlaps(o.startDate, o.endDate, mine.startDate, mine.endDate));
  const busyDriver = (driverId: number) => others.find((o) => o.driverId === driverId && overlaps(o.startDate, o.endDate, mine.startDate, mine.endDate));

  if (mine.vehicleId !== null) {
    const v = input.fleet.find((x) => x.id === mine.vehicleId);
    if (!v) push("vehicle", "VEHICLE", "The vehicle assigned is no longer in the fleet.");
    else {
      const other = busyVehicle(v.id);
      const docs = documentProblem(v, mine.endDate);
      if (!v.active) push("vehicle", "VEHICLE", `${v.registrationNo} is not active.`);
      else if (other) push("vehicle", "VEHICLE", `${v.registrationNo} is already on booking ${other.reference} (${day(other.startDate)} to ${day(other.endDate)}).`);
      else if (docs) push("vehicle", "VEHICLE", `${v.registrationNo}: ${docs}.`);
      else if (mine.seatsNeeded !== null && v.seats < mine.seatsNeeded) push("vehicle", "VEHICLE", `${v.registrationNo} has ${v.seats} seats; the party needs ${mine.seatsNeeded}.`);
    }
  }
  if (mine.driverId !== null) {
    const d = input.drivers.find((x) => x.id === mine.driverId);
    if (!d) push("driver", "DRIVER", "The driver assigned is no longer on the list.");
    else {
      const other = busyDriver(d.id);
      if (!d.active) push("driver", "DRIVER", `${d.name} is not active.`);
      else if (other) push("driver", "DRIVER", `${d.name} is already on booking ${other.reference} (${day(other.startDate)} to ${day(other.endDate)}).`);
    }
  }

  const freeVehicles = input.fleet
    .filter((v) => v.active && !busyVehicle(v.id) && (mine.seatsNeeded === null || v.seats >= mine.seatsNeeded))
    .map((v) => ({ ...v, problem: documentProblem(v, mine.endDate) }))
    .sort((a, b) => Number(a.problem !== null) - Number(b.problem !== null));
  const freeDrivers = input.drivers.filter((d) => d.active && !busyDriver(d.id));
  return { clashes, freeVehicles, freeDrivers };
}

/** FR-11.3: what still stands in the way of Confirmed. A clash with an accepted override no longer does. */
export function openClashes(clashes: readonly Clash[]): Clash[] {
  return clashes.filter((c) => c.override === null);
}
