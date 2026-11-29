# ADR 0054: Activities come before Transport & guide

Status: accepted and built (2026-11-30). The product owner asked for the Activities step to come before Transport & guide, because the activities (city tours today, other places later) change the distance driven.

## Decision

- **The steps are now** 1 Trip, 2 Destinations, 3 Accommodation, 4 Extras & Specials, **5 Activities, 6 Transport & guide**, 7 Review & price. The step numbers behind the issues, the "furthest step reached" of a Draft and the Back and Save and continue links were renumbered together (an issue about a distance or the vehicle belongs to step 6, one about an activity to step 5).
- **Accommodation Only** skips Transport & guide (step 6) and goes from Activities to the review; **Transport Only** skips steps 3 and 4 and goes from Destinations to Activities.
- **"Distances driven" on the Transport step lists the places of the activities** among the drives, day by day: the default distances first and last, the legs between destinations, and each activity on its day (a city tour with the distance Head Office recorded for it, an attraction or site-tour package with "no extra distance" until it has one). They are read-only there; the distance of a city tour is set in Admin > City tours (ADR 0053), and the Agent changes the activities on the Activities step.
- The Activities step ends with Save and continue to Transport & guide.

## Trade-offs

- **A Draft saved before this change has its "furthest step" in the old numbering.** A Draft that had reached the old step 5 or 6 reopens at the step that is now numbered so, which may be Activities rather than Transport; nothing is lost, and the issues are worked out again from the plan each time.
- **Attractions have no distance yet,** so they appear in the list of drives without one; a distance for attractions would be a field of the attraction, like a city tour's.
