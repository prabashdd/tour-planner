import { describe, expect, it } from "vitest";
import { checkAvailability, documentProblem, openClashes, type AvailabilityInput, type FleetVehicle } from "./availability";

const van: FleetVehicle = { id: 1, registrationNo: "VAN-1", typeId: 3, typeName: "Van", seats: 9, active: true, insuranceExpiry: "2030-01-01", revenueLicenseExpiry: "2030-01-01" };
const base = (over: Partial<AvailabilityInput> = {}): AvailabilityInput => ({
  mine: { id: 1, startDate: "2027-02-06", endDate: "2027-02-11", vehicleId: null, driverId: null, holds: [], seatsNeeded: 4 },
  others: [],
  roomUnits: new Map(),
  fleet: [van],
  drivers: [{ id: 7, name: "Nimal", phone: null, active: true }],
  overrides: new Map(),
  ...over,
});

describe("rooms (FR-11.2)", () => {
  const hold = { propertyId: 5, roomId: 50, checkIn: "2027-02-06", checkOut: "2027-02-08", rooms: 2 };
  const units = new Map([[50, { roomName: "Deluxe Room", propertyName: "Demo Galle Fort Residence", unitCount: 3 }]]);
  const other = (checkIn: string, checkOut: string, rooms: number, id = 2) => ({ id, reference: `QT-${id}`, vehicleId: null, driverId: null, startDate: checkIn, endDate: checkOut, holds: [{ propertyId: 5, roomId: 50, checkIn, checkOut, rooms }] });

  it("is clear while the hotel's units are enough", () => {
    expect(checkAvailability(base({ mine: { ...base().mine, holds: [hold] }, roomUnits: units, others: [other("2027-02-06", "2027-02-08", 1)] })).clashes).toEqual([]);
  });

  it("clashes when other bookings leave too few units on a night, and says which night", () => {
    const a = checkAvailability(base({ mine: { ...base().mine, holds: [hold] }, roomUnits: units, others: [other("2027-02-07", "2027-02-09", 2)] }));
    expect(a.clashes).toHaveLength(1);
    expect(a.clashes[0]).toMatchObject({ kind: "ROOM", key: "room:5:50:2027-02-06" });
    expect(a.clashes[0]!.message).toContain("Demo Galle Fort Residence, Deluxe Room");
    expect(a.clashes[0]!.message).toContain("7 Feb");
  });

  it("a stay that ends the day another begins does not clash (check-out day is free)", () => {
    expect(checkAvailability(base({ mine: { ...base().mine, holds: [hold] }, roomUnits: units, others: [other("2027-02-04", "2027-02-06", 3)] })).clashes).toEqual([]);
  });

  it("cannot compare when the hotel's unit count is not known", () => {
    const unknown = new Map([[50, { roomName: "Deluxe Room", propertyName: "X", unitCount: null }]]);
    expect(checkAvailability(base({ mine: { ...base().mine, holds: [hold] }, roomUnits: unknown, others: [other("2027-02-06", "2027-02-08", 9)] })).clashes).toEqual([]);
  });
});

describe("vehicles and drivers (FR-11.2)", () => {
  const busy = { id: 2, reference: "QT-2027-0002", vehicleId: 1, driverId: 7, startDate: "2027-02-10", endDate: "2027-02-14", holds: [] };

  it("offers only vehicles that are free, active and big enough, papers in order first, and says when the papers do not cover the trip", () => {
    const small = { ...van, id: 2, registrationNo: "CAR-1", seats: 3 };
    const expired = { ...van, id: 3, registrationNo: "VAN-OLD", insuranceExpiry: "2027-02-09" };
    const off = { ...van, id: 4, registrationNo: "VAN-OFF", active: false };
    const a = checkAvailability(base({ fleet: [van, small, expired, off], others: [] }));
    expect(a.freeVehicles.map((v) => [v.registrationNo, v.problem === null])).toEqual([["VAN-1", true], ["VAN-OLD", false]]);
    expect(a.freeVehicles[1]!.problem).toContain("insurance expires on 9 Feb 2027");
    expect(checkAvailability(base({ fleet: [van], others: [busy] })).freeVehicles).toEqual([]);
    expect(checkAvailability(base({ others: [busy] })).freeDrivers).toEqual([]);
  });

  it("a trip that ends before the other begins leaves both free", () => {
    const later = { ...busy, startDate: "2027-02-12" };
    const a = checkAvailability(base({ others: [later] }));
    expect(a.freeVehicles).toHaveLength(1);
    expect(a.freeDrivers).toHaveLength(1);
  });

  it("flags an assigned vehicle or driver that is now busy, inactive, out of date or too small", () => {
    const a = checkAvailability(base({ mine: { ...base().mine, vehicleId: 1, driverId: 7 }, others: [busy] }));
    expect(a.clashes.map((c) => [c.key, c.kind])).toEqual([["vehicle", "VEHICLE"], ["driver", "DRIVER"]]);
    expect(a.clashes[0]!.message).toContain("QT-2027-0002");
    expect(checkAvailability(base({ mine: { ...base().mine, vehicleId: 1 }, fleet: [{ ...van, active: false }] })).clashes[0]!.message).toContain("not active");
    expect(checkAvailability(base({ mine: { ...base().mine, vehicleId: 1 }, fleet: [{ ...van, insuranceExpiry: "2027-02-08" }] })).clashes[0]!.message).toContain("insurance expires on 8 Feb 2027");
    expect(checkAvailability(base({ mine: { ...base().mine, vehicleId: 1, seatsNeeded: 12 } })).clashes[0]!.message).toContain("9 seats");
  });

  it("an accepted override no longer stands in the way, but stays on the record", () => {
    const overrides = new Map([["vehicle", { reason: "Swapping with the other booking", by: "u1", at: new Date() }]]);
    const a = checkAvailability(base({ mine: { ...base().mine, vehicleId: 1 }, others: [busy], overrides }));
    expect(a.clashes).toHaveLength(1);
    expect(a.clashes[0]!.override?.reason).toBe("Swapping with the other booking");
    expect(openClashes(a.clashes)).toEqual([]);
  });
});

describe("documentProblem", () => {
  it("is null when both papers last past the trip", () => {
    expect(documentProblem({ insuranceExpiry: "2027-12-31", revenueLicenseExpiry: null }, "2027-02-11")).toBeNull();
    expect(documentProblem({ insuranceExpiry: null, revenueLicenseExpiry: "2027-02-10" }, "2027-02-11")).toContain("revenue licence");
  });
});
