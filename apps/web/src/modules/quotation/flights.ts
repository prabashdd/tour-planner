/**
 * The flights (ADR 0035): the Agent enters them when the client confirms, not when the quotation is made, and a Manager can correct them until the trip
 * is under way. They live beside the frozen plan, never inside it, so the price and the day plan the Manager approved do not move.
 */
import { z } from "zod";
import type { Plan } from "./plan";

export type FlightDetails = { arrivalFlight: string; arrivalTime: string | null; departureFlight: string; departureTime: string | null };

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30");

/** What a form submits: the times may be blank until they are checked. */
export const flightInputSchema = z.object({
  arrivalFlight: z.string().trim().max(60, "At most 60 characters"),
  arrivalTime: clock.or(z.literal("")),
  departureFlight: z.string().trim().max(60, "At most 60 characters"),
  departureTime: clock.or(z.literal("")),
});
export type FlightInput = z.input<typeof flightInputSchema>;

/** The flights a quotation has: what was entered at confirmation, else what the plan carries (a quotation made with the times in Step 1). */
export function effectiveFlights(plan: { arrival: { flight: string; time: string | null }; departure: { flight: string; time: string | null } }, stored: FlightDetails | null | undefined): FlightDetails {
  if (stored) return stored;
  return { arrivalFlight: plan.arrival.flight, arrivalTime: plan.arrival.time, departureFlight: plan.departure.flight, departureTime: plan.departure.time };
}

/** A trip with transport needs both flights (number and time) before the Agent can confirm; Accommodation Only needs none. Returns the field errors. */
export function flightProblems(flights: FlightDetails, tripType: Plan["tripType"]): Record<string, string> {
  if (tripType === "ACCOMMODATION_ONLY") return {};
  const errors: Record<string, string> = {};
  if (!flights.arrivalFlight.trim()) errors.arrivalFlight = "Enter the arrival flight";
  if (!flights.arrivalTime) errors.arrivalTime = "Enter the arrival time";
  if (!flights.departureFlight.trim()) errors.departureFlight = "Enter the departure flight";
  if (!flights.departureTime) errors.departureTime = "Enter the departure time";
  return errors;
}

export function toFlightDetails(input: z.output<typeof flightInputSchema>): FlightDetails {
  return { arrivalFlight: input.arrivalFlight, arrivalTime: input.arrivalTime || null, departureFlight: input.departureFlight, departureTime: input.departureTime || null };
}
