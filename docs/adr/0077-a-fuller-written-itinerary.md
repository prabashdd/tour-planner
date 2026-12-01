# ADR 0077: A fuller written itinerary

Status: accepted and built (2026-12-01). The product owner asked ChatGPT to add more detail to the itinerary.

## Decision

- **The writer's instructions ask for more** (ADR 0017's prompt): an intro of four or five sentences, six to nine sentences (about 100 to 150 words) for each day, and a closing of three or four. Each day describes what the guests see and feel at each place of the plan, in order: the setting, the history, culture or wildlife, the drive between places, the hotel (named) and the meals the plan gives.
- **The guard rails are unchanged.** The model still gets no guest details and no prices, still must not change, add or remove a place, hotel or time, may use only well-known facts about the places the plan names, and the timed lines stay the system's own.
- **The limits grow to fit:** intro 1,200 characters (was 800), a day's story 1,500 (800), closing 700 (500). Text already saved stays valid. The edit page's boxes are taller to match.
- **The wait is longer:** a call to OpenAI may take 90 seconds (was 45), because a fuller answer for a long trip takes the model longer.

## Trade-offs

- Longer stories make a longer Itinerary PDF and more to proofread; the Manager still reads and edits every day before it is saved.
- "Well-known facts" is an instruction, not a check: the model can still be wrong about a place, so a person reads the draft.
- Both the Draft with ChatGPT button and the prompt pasted into ChatGPT use the new wording; a draft made earlier is not rewritten.
