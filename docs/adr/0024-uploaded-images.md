# ADR 0024: Pictures Head Office uploads, shown when Google's photos are off or empty

Status: accepted and built (2026-11-23). **Amended the same day by ADR 0025: the pictures are files in storage, not rows in the database, and they also go on the Itinerary PDF and the client link.** The product owner: when the Google API is turned off, look for uploaded images; so there has to be an upload feature for destinations, attractions and vehicles.

## Decision

- **A small image store** (`masterdata.image`, migration 0025): a picture belongs to a *subject*: a `destination`, an `attraction`, a `vehicle_type` or a `vehicle`. Each upload is checked (JPEG, PNG or WebP, under 4 MB), turned upright, scaled to fit 1400 px, re-encoded as a JPEG (which drops camera and location data) and kept, with a 360 px copy for the screen, in file storage (ADR 0025). Up to 6 pictures per subject, with an optional caption. Uploading and removing need the master-data write permission and are audited. The row points at its subject by kind and id, so there is no foreign key, and the pictures of a subject that is later removed would stay behind (destinations and attractions are switched off, not deleted).
- **Where Head Office uploads them:** a "Pictures of ..." card under the edit form of a destination, an attraction, a vehicle type and a vehicle (Master data > Destinations, Attractions, Vehicles and drivers). The card's thumbnails are served by `/admin/master-data/images/[id]`.
- **What the Agent sees:** the same Photos button and gallery as for Google's photos. For a destination or attraction the gallery shows **Google's photos when they are on and Google has some, otherwise the uploaded pictures** (the gallery says which: "from Google" or "uploaded by Head Office"). While Google's photos are off, a destination or attraction shows the button only if it has an upload; while they are on it shows for all of them, since Google may have some. Vehicles have no Google lookup: their button shows only when something was uploaded, and a vehicle with no picture of its own shows its type's.
- **Where the buttons are:** Plan Tour step 2 (destinations), the activities step and the Agent's itinerary (destinations and attractions, as before), Plan Tour step 5 ("Pictures of" the vehicle types that have some) and the booking's Vehicle and driver card (the assigned vehicle). Still Agents only in the gallery (`place_photos_view_access`); ADR 0025 puts them on the client link and the Itinerary PDF too.
- **Serving:** `/place-photos` gives the gallery list (now with its `source`), and `/place-photos/image` serves an uploaded picture (`upload:<id>`) from file storage or passes Google's through; the server-action upload limit is 5 MB again.

## Trade-offs

- The row points at its subject by kind and id, with no foreign key.
- There is no bulk upload and no reordering; the first picture added is shown first.
