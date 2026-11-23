# ADR 0016: City tour mini itineraries, and drafting their wording with AI

Status: accepted (2026-11-22). The product owner asked that each city tour have its own mini itinerary in the same format as the full one, that the full itinerary include the body of these, and asked how the wording could be produced, since users today write itineraries in ChatGPT.

## Context

A city tour showed in the day as one line ("Colombo City Tour (about 4 h), stops: ..."). The wording of an itinerary is prose, which Head Office or a Manager would otherwise write by hand for every stop of every tour. Google Places cannot supply it: its content may not be stored beyond a place ID (ADR 0008), and it describes places rather than writing an itinerary.

## Decision

- **Each stop and tour carries its wording.** A stop has a short text for the guests and the minutes spent there (blank = an equal share of the tour's length, in steps of 5 minutes, at least 15). A tour has an opening line and a closing line. Head Office and Managers edit them on the City tours screen.
- **The mini itinerary is built, not stored.** `citytour/itinerary.ts` turns the stops that are on the tour (every Always stop and each on-request stop the Agent ticked, in season) into lines of time and text, in the same shape as a day's timeline. Unticked stops are left out and the times close up. The day's timeline entry carries these as `details`, and the full Itinerary PDF, the client link and the printed page show them under the tour's line, in place of the "stops: ..." list.
- **The Agent can reword it for one quotation** (owner: yes). The plan's activity entry keeps `textOverrides` by "intro", "closing" or a stop id. A blank text, or one equal to the standard wording, is dropped, so later changes by Head Office still show. The wording form is on Step 6 under "Stops and prices".
- **Only for confirmed bookings** (owner: "itinerary should only be available for confirmed quotations"). The wording is shown on the quotation page and the printed page only when the quotation is Confirmed, In Progress or Completed; the client link strips it before that; the Itinerary PDF is only made at confirmation. The plain timed day-by-day plan (times, places, drives) is unchanged and still shows earlier: it is the working schedule and the client link exists from Finalized (FR-14.1).
- **Drafting the wording, option A: "Draft with AI".** A button on the City tours form asks OpenAI for the opening, the closing and a sentence or two for each stop, and fills the form. Nothing is saved until a person reads it and saves the tour. New module `ai` (depends on `shared` and `settings`): one call to the Chat Completions endpoint asking for a JSON object, a model name from Settings, a 45-second timeout, and plain messages for a refused key, a used-up budget or a wrong model. The key is a write-only secret in Settings > AI drafting (administrators only), or the `OPENAI_API_KEY` variable, and should be a restricted key from its own OpenAI project with only Model capabilities set to Request. **Only the tour name, its destinations and the stop names are sent**: no guest, booking or price data.
- **Option C: copy a prompt for ChatGPT, for Managers and Head Office.** The same button row has "Copy prompt for ChatGPT" and a box to paste the reply back, which fills the form the same way (needs no key). The whole-trip itinerary (intro, a heading and story for each day) is ADR 0017, which replaced the plain copy-prompt button on the documents card.
- **The prompt is one pure function** (`citytour/drafting.ts`), so the button and the copy option say the same thing: English, warm and brief, one or two sentences per stop, no prices, hours or times, nothing it is not sure of. The reply is read leniently (a code fence or a sentence around the JSON is fine), matched to stops by name and cut to the form's lengths.

## Trade-offs

- A draft is only as good as the model: Head Office must read it. That is why nothing is saved by the button and why drafting is at authoring time rather than for every quotation.
- Per-quotation AI writing (option B) is not built; the prompt copy on a confirmed booking is the manual route.
- The model name is a setting (default `gpt-4.1-mini`); OpenAI retires names over time, and the error says to check it.
- The mini itinerary of a tour sits inside one day; a tour in two destinations is listed under its main destination.
- The Itinerary PDF layout of the nested lines was checked by generating the PDF in a test, not by eye.
