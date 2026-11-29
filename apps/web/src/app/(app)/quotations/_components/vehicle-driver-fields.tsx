"use client";

import { useState } from "react";
import { SelectField } from "@/components/ui/field";
import type { DriverOption, VehicleOption } from "@/modules/booking/server";

/**
 * The vehicle and the driver of a booking. Choosing a vehicle picks its usual driver (Master data > Vehicles) when that driver is free on the trip's
 * dates; the driver can still be changed, and a vehicle with no usual driver, or whose driver is busy, leaves the driver as it was.
 */
export function VehicleDriverFields({
  vehicle,
  driver,
  freeVehicles,
  freeDrivers,
}: {
  vehicle: { id: number; label: string } | null;
  driver: { id: number; name: string } | null;
  freeVehicles: VehicleOption[];
  freeDrivers: DriverOption[];
}) {
  const [vehicleId, setVehicleId] = useState(vehicle ? String(vehicle.id) : "");
  const [driverId, setDriverId] = useState(driver ? String(driver.id) : "");
  const [hint, setHint] = useState<string | null>(null);

  const chooseVehicle = (value: string) => {
    setVehicleId(value);
    const usual = freeVehicles.find((v) => String(v.id) === value)?.usualDriverId ?? null;
    if (usual === null) {
      setHint(null);
    } else if (freeDrivers.some((d) => d.id === usual)) {
      setDriverId(String(usual));
      setHint("This vehicle's usual driver, picked for you. Choose another if you wish.");
    } else {
      setHint("This vehicle's usual driver is not free on these dates: choose a driver.");
    }
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
      <SelectField label="Vehicle" name="vehicleId" value={vehicleId} onChange={(e) => chooseVehicle(e.target.value)}>
        <option value="">Not chosen</option>
        {vehicle && !freeVehicles.some((v) => v.id === vehicle.id) ? <option value={vehicle.id}>{vehicle.label} (clashes)</option> : null}
        {freeVehicles.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
            {v.warning ? ` (${v.warning})` : ""}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Driver"
        name="driverId"
        value={driverId}
        hint={hint ?? undefined}
        onChange={(e) => {
          setDriverId(e.target.value);
          setHint(null);
        }}
      >
        <option value="">Not chosen</option>
        {driver && !freeDrivers.some((d) => d.id === driver.id) ? <option value={driver.id}>{driver.name} (clashes)</option> : null}
        {freeDrivers.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
