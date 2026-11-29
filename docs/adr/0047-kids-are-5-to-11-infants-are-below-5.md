# ADR 0047: Kids are aged 5 to 11, infants are below 5

Status: accepted and built (2026-11-30). The product owner defined the two groups of children: **Kids** are above 5 and below 12, **Infants** are below 5. Until now an infant was a child under 2 and a kid was aged 2 to 11.

## Decision

- **Infants are children below 5**, counted as a number. **Kids are aged 5 to 11**, each with the exact age, because hotels set child rules by age. Age 5 counts as a kid, so the two groups meet without a gap; a guest of 12 or over is an adult, as before.
- **The trip step** (Step 1) says "Kids (5 to 11, below 12)" and "Infants (below 5)"; a kid's age is chosen from 5 to 11. Saving a trip with a kid below 5 is refused with "a child below 5 is an infant".
- **What it changes in price.** An infant stays free in the parents' bed and pays no entrance fee, and a kid pays the hotel's child rate and the child entrance fee. A child aged 2, 3 or 4 used to be a kid, charged under the hotel's child rules (for example half the adult rate, or free sharing where the hotel says so); such a child is now an infant and costs nothing for the stay. The hotel text on the quotation says "infant(s) below 5 stay free of charge in the parents' bed".
- **Quotations made before this change** keep working. A saved plan that holds a kid aged 2 to 4 still loads and is priced as it was (a confirmed quotation's frozen price does not change), and the plan carries a warning on Step 1: take the kid out and add an infant. The kid's age stays on the age list so the form shows it. A new save of the trip step must use the new groups.

## Trade-offs

- **A cheaper quotation for the same family.** A party with a 3-year-old now costs less than the same party did, because the child is free. That is the owner's rule, but it also means a hotel whose rates say the child rate starts at 2 is no longer charged that rate for those ages: the hotel's own contract is not what the quotation follows here, so a hotel that charges for under-5s will be quoted too low.
- **Hotel child rules for ages 2 to 4 are now unreachable** by a new quotation (the rule rows stay in master data and still apply to older quotations).
- Age 5 is a kid. If "above 5" was meant strictly, a 5-year-old would be in neither group; this keeps the groups complete.
