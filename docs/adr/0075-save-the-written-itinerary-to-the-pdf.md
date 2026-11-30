# ADR 0075: Saving the written itinerary makes the PDF

Status: accepted and built (2026-12-01). The product owner found that a saved written itinerary (ADR 0017) was not in the Itinerary PDF, and asked for it to be saved so that it opens through the PDF, without the "Issue to the client" step.

This replaces the "Save the draft" / "Issue to the client" pair of ADR 0017.

## Decision

- **One button, "Save and make the PDF".** It stores the text as the booking's written itinerary and makes the next version of the Itinerary document with it (the earlier versions stay on file, FR-12.6). The Itinerary PDF, the Word file and the client link all carry it from then on. The page links to the PDF just made.
- **The form stays open after saving**, with the saved text, so a Manager can change a word and save again. Each save makes another version of the PDF. Before, issuing cleared the draft and the text could not be edited again without starting over.
- **No review gate before the client link shows it.** Nothing is held back: what is saved is what the link shows. An Agent can share the link only once the Manager has confirmed the tour (ADR 0073), so a Manager still has the time to read it before it goes out.
- **"Discard the draft" removes only the draft being edited.** The saved written itinerary, and the PDF with it, stay.
- Who may write it, when (Confirmed or In Progress), the three ways to start a draft, and what is sent to ChatGPT are unchanged.

## Trade-offs

- A version of the PDF is made on every save, so a Manager who saves ten times has ten versions. They are small and the latest is the one listed first; a "save without a new version" option is not built.
- A change not yet saved is not in the PDF; the page says so beside the button.
