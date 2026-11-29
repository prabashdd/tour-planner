# ADR 0058: The Manager's review costs offer "Miscellaneous" only

Status: accepted and built (2026-11-30). The product owner said most of the kinds in the Cost dropdown of "Costs you add during review" are already covered elsewhere, and asked for "Miscellaneous" only.

## Decision

- **The Cost dropdown has one option, Miscellaneous.** Airport Parking and Airport Entrance Fees are now the arrival day charges (ADR 0050), the guide's room is in the guide costs (ADR 0052), and entrance fees by nationality are charged with the attractions and city tours in Activities. The configured types (including "Sightseeing Entrance Fees (by nationality)") are no longer offered.
- **A Miscellaneous cost is the free-form one that FR-18 already had as "Other cost":** a description, a quantity and an amount in US dollars typed by the Manager, with an optional note. It is its own line, priced with the Agent's markup. The form's labels and hint say so (there is no "configured rate" to leave blank). The server action always adds this free-form kind, so a crafted request cannot add a configured type.
- **Kept, not removed:** `addMiscCost` still understands configured types, the types and their rates stay in Master data > Reference lists, and the table `quotation_misc_cost` is shared with Extra National Guide accommodation. This is a narrowing of what the Manager is offered, not a removal of FR-18; removing the types and their rates is a separate decision.
- **The review form's add buttons no longer lose their columns:** the "Added" message sits above the fields instead of inside the grid.

## Trade-offs

- A Manager can no longer add a sightseeing fee at the configured nationality rate; they type the amount. The fees of attractions and city tours chosen in Activities are unaffected.
- Master data still lets Head Office keep miscellaneous cost types and rates that nothing offers any more, until they are removed.
