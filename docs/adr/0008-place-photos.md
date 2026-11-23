# ADR 0008: Photos of a hotel or attraction, from Google, never stored

Amendment (ADR 0022): hotels no longer have photos at all; this ADR now applies to attractions only.

Amendment (ADR 0019): a place's Google id is now stored, so the lookup runs once per place and only when a button is pressed.

Status: accepted as a prototype (2026-11-21)

## Context

Agents choose hotels and attractions by name and want to see them. The product owner asked for photos "straight from Google",
shown in a modal, not saved, only for Agents, with the option left out when there are none. It may also serve the itinerary
later (Phase 6).

## Decision

- **Google Places API (new)**, not a scrape of Google Images. Search by "name, destination, Sri Lanka", read the place's photo
  references, and fetch each picture when it is looked at. Scraping image search breaks Google's terms and breaks without notice;
  the Places API is meant for this, returns the author of each photo, and its terms allow showing the pictures, not keeping them.
- **Nothing is stored.** A short in-memory note (30 minutes) says "this place has these photo references", so opening a page twice
  does not search twice. No picture bytes, no place details, no database rows.
- **Server only.** The browser asks `/place-photos` (which photos) and `/place-photos/image` (one picture, passed through). The API
  key stays on the server. The image route accepts only a reference of the form `places/<id>/photos/<id>` (no address of
  its own, so it cannot be used to fetch anything else) and only an `image/*` answer, sent on with `nosniff` and a locked-down
  content-security policy.
- **A switch for Head Office**: Settings > Google services > "Photos of hotels and attractions for Agents" (`system.place_photos_enabled`, on by
  default). Off, the button disappears and both routes refuse at once, whatever the key. The feature is on only when the switch is
  on **and** the key is set.
- **Agents only** (`place_photos_view_access`, migration 0009: Agent, and Head Office which holds every permission). The page leaves
  the button out for everyone else and for any place with no photos; with no key set, the feature does not exist.
- **Guarding against the wrong place.** Google returns its best match; the result is used only if it shares a distinctive word
  with the name asked for (ignoring "hotel", "resort", "tour"...). A name with nothing distinctive ("Colombo City Tour") takes
  Google's best match.
- **Shown** in a modal: large picture, thumbnails, arrows and swipe, the next picture loaded ahead, the photo's author, and a note
  that the pictures come from Google Maps and are not saved. The Photos button is hidden in print.

## Trade-offs

- It costs money per lookup (a Text Search with photos, then one Photo request per picture shown) and needs a billing account
  and an API key; set a quota and an alert. Off until a Places API key is set, in Settings > Google services (stored encrypted, ADR 0010) or, as a fallback, in `GOOGLE_PLACES_API_KEY`. `GOOGLE_PLACES_BASE_URL` exists for tests.
- Pictures are Google's, so we cannot put them on a printed itinerary or voucher without a licence for that use; Phase 6 should use
  the hotels' own photos (Head Office uploads) for documents, and Google's only on screen. Done in ADR 0018.
- A small hotel or a site with an unusual name may match nothing; then there is no button, by design.
- The wrong place can still match on a shared word; the Agent sees the place's name in the modal title, which is ours, not Google's.
