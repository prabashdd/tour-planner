# ADR 0031: No Manager teams, no review policy

Status: accepted and built (2026-11-24). The Agents work for other companies; a submitted quotation waits for any Manager (ADR 0029). The product owner agreed to remove the Manager assignment and the per-Manager review policy, which no longer decided anything.

## Decision

- **Removed:** the "Manager" assignment on a user (the dropdown on an Agent's page, `assignManager`, `getTeam`, `listManagers`, the Manager column in the users list, the "Your team" card on a Manager's dashboard, the Team card on a Manager's user page); the Review policy page and its menu entry; `setTeamPolicy` and the policy functions; the setting "Manager review required below this markup".
- **Every Agent's quotation is reviewed** (ADR 0027), whatever the markup. There is no rule to configure (ADR 0032 says whose quotation is exempt).
- **Database (migration 0028):** drops the table `quotation.team_policy` and the column `identity.users.manager_id` with its index and foreign key. The assignments held there were not used any more and are lost.
- **Kept:** an Agent's company (the partner company they work for) and `quotation.manager_id`, which is now only "the Manager who approved or returned it" (ADR 0029).

## Trade-offs

- If Head Office later wants a team or a rule (for example, only some Managers review some Agent companies), it has to be designed again, probably around the Agent's company rather than a Manager.
- A stored value for the removed setting stays in the settings table; nothing reads it.
