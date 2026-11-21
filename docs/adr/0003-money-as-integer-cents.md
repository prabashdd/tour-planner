# ADR 0003: Money is integer US cents

Status: accepted (2026-11-21)

## Context

FRS FR-9.2: quote and bill in USD only. Some Head Office rates are held in LKR (vehicle and transport per km, Tuk Tuk fares,
guide accommodation) and must be converted with a Head Office-maintained rate. Floating point is not acceptable for prices.

## Decision

- In code, money is an **integer number of US cents** (`Cents`, `src/modules/shared/money.ts`). In the database it is
  `numeric(12,2)`; `toDecimalString` / `parseUsd` convert exactly.
- **Rounding:** each priced line is rounded to a whole cent, **half away from zero**, at the line; totals are sums of rounded
  lines. Percentages (18% entry-fee tax, markup, promotions) and multiplications (km, nights, people) go through BigInt arithmetic.
- **LKR -> USD** conversion uses the exchange rate in Settings (up to 4 decimals) and rounds the same way. The rate in force when a
  quotation is Finalized is stored on it, so a Finalized price never changes.
- Rates are versioned (`effective_from` / `effective_to`, never overwritten); the rate used by a line is recorded on the line.

## Consequences

- The FRS arithmetic is exactly testable (`money.test.ts`).
- Every consumer of prices uses the same helpers; no `Number` maths on money elsewhere (code review rule).
