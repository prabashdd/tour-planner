# ADR 0022: No hotel photos; the Agent's button opens the hotel's website

Status: accepted and built (2026-11-23). The product owner asked to remove the hotel images feature and to use its button to open the hotel's website in a new tab.

## Context

Hotels had pictures in three ways: Head Office's own uploads (ADR 0018: stored resized JPEGs, shown on the Itinerary PDF and the client link), Google's photos looked up live for the client link when a hotel had none of its own (ADR 0018), and the Agents' "Photos" gallery beside a chosen hotel (ADR 0008, 0019).

## Decision

- **Removed for hotels:** the `masterdata.property_photo` table and its code (upload, resize, the image route, the card on the hotel page, the 5 MB server-action limit), the hotel pictures on the Itinerary PDF, the photos and the photo route on the client link, the Agents' hotel gallery, and the hotel's stored Google place id (`property.google_place_id`). Migration 0023 drops the table and the column; uploaded photos are deleted with it.
- **The button.** Where the Photos button stood beside a chosen hotel (Plan Tour step 3 and the quotation view) there is now **Hotel website**: a link to the hotel's own website (`property.website`, shown as an absolute link even if it was typed "www.example.com"; only http and https links), opening in a new tab with `rel="noopener noreferrer"`. A hotel with no website has no button. It needs no key, makes no request and stores nothing. Anyone who can see the plan sees it, not only Agents.
- **Kept:** the Google Photos gallery for **attractions** (ADR 0008 and 0019 still apply to them, with the same Settings switch and key, and the same Agent permission). The PDFs keep their Google Maps links, and the hotel's link is now labelled "Map" (it no longer promises photos); a hotel's website link is on the PDFs as before.

## Trade-offs

- The client link and the Itinerary PDF show no hotel pictures at all, only the hotel's name, room and a link to its website (PDF) or nothing (client link).
- The hotel's website is only as good as the address Head Office typed on the hotel record.
- The Google Places cost falls further: only attractions look up photos.
- The `sharp` package, which only the photo upload used, is no longer needed by the code.

## Update (ADR 0042)

The button also shows on each hotel offered while the Agent is choosing (the stay step), not only after a hotel is chosen.
