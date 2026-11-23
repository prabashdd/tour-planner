# ADR 0017: The written itinerary, made by ChatGPT and issued by a Manager

Status: accepted (2026-11-22). The product owner asked for the full itinerary to be made by ChatGPT, not only the wording of city tour stops (ADR 0016), because users today write itineraries in ChatGPT.

## Decision

- **What ChatGPT writes.** For a confirmed booking: an **intro**, a **heading and a short story for each day**, and a **closing**. The **timed lines of each day stay the system's own** (times, places, hotels, drives, and each city tour's mini itinerary from ADR 0016) and are printed beside the text unchanged. So ChatGPT can never change a time or invent a place; the worst it can do is write a poor sentence, which a person reads before it is issued.
- **Who and when** (owner's answers). Managers and Head Office only (`booking_operations_access`), only while the booking is **Confirmed or In Progress**. Agents see the result but cannot write it.
- **Three ways to start a draft**, on `/quotations/<id>/itinerary` (linked from the documents card): **Write with ChatGPT** (the OpenAI API through the `ai` module, ADR 0016), **paste a ChatGPT reply** (after copying the prompt; needs no key), or **a blank draft** to write by hand. The prompt holds the party size, each day's timed lines, the tour wording and the hotels, and **no guest names, contacts or prices** (tests check this). The reply is read leniently (a code fence or a sentence around the JSON is fine), kept to exactly the booking's day numbers, tidied and cut to length.
- **Review before it is issued** (owner's answer). The draft is shown for editing: intro, each day's heading and story beside that day's planned lines, closing. **Save the draft** or **Issue to the client**. Nothing reaches the client before that.
- **Issuing** stores the text as the booking's written itinerary and makes the **next version of the Itinerary document** (the earlier version stays on file, FR-12.6). The **Itinerary PDF** carries it (intro above "Day by day", each day's heading and story, the closing), and so does the **client link**. A later re-issue of the documents (a hotel's phone changed) keeps it. Only the Itinerary gets a new version when it is issued.
- **Storage.** `booking.written_itinerary`, one row per reservation: the `draft` being edited and the `issued` text, as JSON, with who and when. Drafting, saving, discarding and issuing are audited.

## Trade-offs

- Because the lines are the system's own, the written text can repeat what a line says (a story saying "visit the temple" above a line "Temple"). That is the price of never inventing a time or a place.
- One written itinerary per booking: issuing again replaces the text and makes another PDF version.
- The client link and the Itinerary PDF show the text only after it is issued; the plain timed plan still shows from Finalized (FR-14.1).
- The OpenAI call was tested against a simulated reply and against OpenAI itself up to its refusal (the account had no credits); a real draft has not been seen yet.
