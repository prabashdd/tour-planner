# ADR 0059: The Agent gives the guest details when confirming

Status: accepted and built (2026-11-30). The product owner asked to move the filling of the guest details (lead guest, email, phone, a name for every traveller, special requests) to the Agent, before "Client confirmed", and to keep the conversion with the Manager: the Agent fills the data and sends.

## Decision

- **The Agent's confirmation form asks for the guest details**, above the flights (ADR 0035): the same fields the Manager used to fill when converting. The button reads "Confirm and send: the client has accepted". Nothing is confirmed until the details are complete.
- **They are checked the same way as before:** a lead guest, an email address or a phone number, a valid email if one is given, and exactly one named traveller for each adult, child and infant on the quotation. The check now lives in the quotation module (`guests.ts`), and the booking module's conversion uses the same one.
- **They are kept on the quotation** (`quotation.guest_details`, migration 0046), like the flights. If the flights or the guest details are not complete, the confirmation is rolled back whole and the Agent is told everything that is missing in one message, with a note beside each field. The form keeps what was typed and the notes appear beside the fields (it no longer empties itself on an error).
- **The conversion is unchanged and still the Manager's** (ADR 0027): the form is the same, now **filled in with what the Agent gave**. The Manager checks it, corrects anything and converts. The guest details can still be corrected on the reservation while it is Converted. An Agent still cannot convert, correct a reservation or allocate anything.
- A quotation the Agent confirmed **before this change** has no kept details; the Manager types them at conversion, as before.

## Trade-offs

- The Agent now needs the travellers' names at the moment the client accepts, which can be earlier than the Agent has them. The Agent cannot confirm without them (a placeholder name is the Agent's choice, and the Manager can correct it while the booking is Converted).
- The guest details are personal data held on the quotation from the confirmation instead of the reservation from the conversion: they are visible to whoever can see the quotation (the owner, Managers, Head Office) and are not copied when a quotation is duplicated.
- ADR 0027 said the Manager enters the guest details at conversion; that line is superseded by this ADR.
