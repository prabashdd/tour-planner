# ADR 0035: The flights are entered when the Agent confirms

Status: accepted and built (2026-11-24). The product owner agreed, because an Agent rarely has the client's flights when the quotation is made. This changes FR-2.5 (flight times required in Step 1).

## Decision

- **Step 1** keeps the four flight fields but they are **optional**. A missing arrival or departure time is a *warning* on the quotation (codes `arrival_time`, `departure_time`), not an error: the quotation can be submitted and approved without them.
- **While no time is known** the first and last day are planned with two standard times from Settings (`quotation.assumed_arrival_time`, default 12:00, and `quotation.assumed_departure_time`, default 18:00; Quotations group). They decide what fits on those days, and nothing else. They are **never printed as a flight time**: the day reads "Meet the guest at the airport (flight time to be confirmed)", with a note for the Agent and the Manager that the day was planned for the standard time. Accommodation Only trips have no flights and no assumption.
- **At the Agent's confirmation** ("Confirm: the client has accepted") the Agent enters the arrival flight and time and the departure flight and time, prefilled with whatever the plan already carries. For a trip with transport all four are required (a Manager of their own quotation confirms the same way); Accommodation Only is asked for none. They are saved on the quotation beside the frozen plan (migration 0030, `quotation.flight_details`), so the price and the day plan the Manager approved do not move.
- **Afterwards** a Manager or Head Office can correct them from the confirmation until the trip is under way (a **Flights** card on the booking, also while the quotation is waiting to be converted). The change is recorded in the quotation's history; the documents show it when they are issued again.
- **Documents and screens** read the flights of the quotation (`effectiveFlights`: the entered ones, else the plan's). In the Itinerary, the first day's "to be confirmed" line becomes "Flight lands; meet the guest at the airport" with the landing time, and the last day's transfer line names the departure time. The Agent's dashboard and the quotation page show the same flights.

## Trade-offs

- A real arrival far from the standard time (a night flight) can leave the first day planned for a different time. The day plan stays as approved; the Manager decides whether to adjust it, or to copy the quotation into a new Draft for a large change.
- The standard times are a planning assumption with no warning at confirmation when the real time differs a lot; the Manager sees the day's note and the flights side by side.
- The Itinerary's frozen day lines are swapped by their exact text, not re-planned: a change of arrival time changes the printed time, not which activities are on the day.
