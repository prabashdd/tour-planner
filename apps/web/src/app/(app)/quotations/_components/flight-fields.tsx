import { TextField } from "@/components/ui/field";
import type { FlightDetails } from "@/modules/quotation";

/** The four flight fields (ADR 0035): asked for when the Agent confirms, and corrected by a Manager later. Times are the airport's local time. */
export function FlightFields({ flights, values, errors }: { flights: FlightDetails; values?: Record<string, string>; errors?: Record<string, string> }) {
  const val = (name: string, fallback: string) => values?.[name] ?? fallback;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <TextField label="Arrival flight" name="arrivalFlight" defaultValue={val("arrivalFlight", flights.arrivalFlight)} error={errors?.arrivalFlight} placeholder="UL 504" required autoComplete="off" />
      <TextField label="Arrives at (local time)" name="arrivalTime" type="time" defaultValue={val("arrivalTime", flights.arrivalTime ?? "")} error={errors?.arrivalTime} required />
      <TextField label="Departure flight" name="departureFlight" defaultValue={val("departureFlight", flights.departureFlight)} error={errors?.departureFlight} placeholder="UL 505" required autoComplete="off" />
      <TextField label="Departs at (local time)" name="departureTime" type="time" defaultValue={val("departureTime", flights.departureTime ?? "")} error={errors?.departureTime} required />
    </div>
  );
}
