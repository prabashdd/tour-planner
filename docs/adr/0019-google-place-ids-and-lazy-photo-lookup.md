# ADR 0019: Keep Google's place id; ask Google for photos only when someone looks

Status: accepted (2026-11-22). **Amended 2026-11-23 by ADR 0022: hotels no longer have photos, so the stored place id and the lookup apply to attractions only.** The first cost sheet (docs/Serene-Travels-Full-Cost-Breakdown.xlsx) showed that the Agents' Photos buttons made up most of the running cost.

## Context

ADR 0008 looked a hotel or attraction up on Google (Text Search) every time a page with a Photos button opened, whether or not the Agent pressed it. A Text Search that asks for a place's name and photos is billed at Google's Text Search Pro rate ($32 per 1,000 after 5,000 free a month), and the gallery loaded up to ten small pictures at $7 per 1,000 (Place Photos, 1,000 free a month) on every open. With 1,500 quotations a month this came to several hundred dollars.

## Decision

- **Find a place once and keep its id.** `masterdata.property.google_place_id` and `masterdata.attraction.google_place_id` (migration 0019). Google's policies page says a place id is exempt from the caching limits and may be stored indefinitely (read 2026-11-22), which is why ADR 0008's rule ("nothing of Google's is stored") has this one exception. The first time a place is wanted, a Text Search asks for its id and name only (the name checks it is the right place), and the id is kept only if the name looks right.
- **List a known place's photos with its id, which is free.** Place Details with the field mask `id,photos` is billed by Google under "Place Details Essentials (IDs Only)", listed as free and unlimited. The list of photo references itself is still never stored (a short in-memory note of 30 minutes, as before). If Google answers "not found" for a stored id (ids can go out of date), the id is dropped and the place is found again.
- **Ask Google only when someone looks.** The Photos button is always shown to Agents when photos are set up, and the lookup is made when it is pressed. With no photos, the button then reads "No photos". Before, it hid itself after a lookup made on every page load.
- **No strip of small pictures in the gallery.** Each small picture was its own Place Photos request. The gallery now shows the picture on screen, loads the next one ahead, and offers numbered buttons to step to the others, so opening it costs two picture requests instead of about eleven.
- The client link (ADR 0018) gets the same benefit automatically: it lists photos through the same function.

## Trade-offs

- Pictures are still charged ($7 per 1,000 after the first 1,000 a month). Head Office's own photos (ADR 0018) and the setting that switches the Agents' button off remove those too.
- A wrong match whose name still shares a word with the place would be kept as its id; Head Office has no screen to clear it yet (clear the column in the database).
- On 2026-11-22 the development key first returned no photos for any place (the Google APIs were not yet enabled on the project); once enabled, a real lookup returned ten photos through the free details request, a picture was served, the place id was stored, and the gallery opened with two picture requests.
