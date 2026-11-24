# ADR 0038: An Agent's company needs an address and a business registration number

Status: accepted and built (2026-11-24), on the product owner's decision.

## Decision

- A company created at an Agent's registration, or by Head Office, **must have an address and a business registration number**, besides its name. Phone and email stay optional: the person registering already gives their own email. The registration form marks both fields required, and the rule is checked on the server (`companyInputSchema`), so a form that sends nothing, or blanks, is refused with a message on each field.
- A company registered **before** this rule may stay without them: Head Office can edit it without filling them in. One that has an address or number cannot lose it by an edit (`companyEditSchema`, checked in `updateCompany`). The edit form marks a field required only where the company already has a value.
- The company's address is printed under its name in the **To** block of invoices and credit notes (ADR 0034).

## Why

Head Office verifies a company before its Agents can sign in; the registration number is what it checks, and what shows two registrations to be the same business. The address completes the invoice's To block.

## Trade-offs

- A sole trader without a registration number cannot register until Head Office creates the company for them and enters whatever number identifies them.
- No format is checked: Agents' companies are often overseas and registration numbers differ by country.
- Companies already registered without the details are not blocked; the dashboard does not chase them. A list of them is a possible follow-up.
