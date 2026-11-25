# ADR 0043: The Itinerary as a Word file, made on demand and never stored

Status: accepted and built (2026-11-25). Managers asked for a Word download of the Itinerary so that they can change it by hand and share it. The product owner chose: made fresh each time and not stored, and for Managers and Head Office only.

## Decision

- **A "Download for Word" link** on the Itinerary row of a confirmed booking (Confirmed or In Progress), shown to Managers and Head Office only. It opens `/quotations/<id>/itinerary/word`, which sends a `.docx` as a download (`QT-2026-0001-Itinerary-to-edit.docx`).
- **Made on demand from the booking as it is now**, with the same facts the next PDF would carry (`gatherContext`: the frozen quotation, the guests, the vehicle and driver, the hotels' current details, the flights, the written itinerary if one was issued, the uploaded pictures). It is **not stored and has no version**: nothing is added to the booking's documents, and nothing is issued. The issued PDFs remain the record; a file that is edited in Word is not one, so the system does not pretend it is.
- **No prices, by construction.** It is built from the same price-free `DocumentContext` as the PDF, never from the priced quotation. A test unpacks the file and checks that no currency sign, no "USD" and none of the quotation's own amounts appear.
- **Who.** The service allows only a person who runs the bookings (`BOOKING_OPERATIONS`: Managers and Head Office); the route returns 403 for anyone else, and 404 for a booking that is not confirmed yet. Agents, Reservation, Transport and Accounts cannot get it (the link is not shown to them and the service refuses them).
- **What it contains**: the cover (client, dates, nights, party, the route in a line, the flights), the day table, every day with its timed plan, the day's facts, tonight's hotel with Map and Hotel website links and any pictures, then where they stay, the places to visit, the transport, what the price includes (in words), the emergency contacts, the notes and tips from Settings, and the closing line. The pictures keep their proportions.
- **How it is made.** The `docx` library (9.15.3, MIT, pinned exactly; a version well over two weeks old), in `modules/booking/itinerary-docx.ts`. The text is real Word text: headings, a table, tab-aligned times, links and a page-numbered footer, so it is easy to change. It was also opened and converted with LibreOffice as an independent check. `fflate` (already installed for the PDF library) is now a declared dev dependency, for the test that unpacks the file.

## Trade-offs

- **It does not look exactly like the PDF.** The red band, the drawn route strip and the card boxes become plain headings, a route line and shaded lines. The content is the same.
- **Edits are outside the system.** Whatever a Manager changes in Word is not tracked, and a changed file shared with a client is not what the system issued. The page says so next to the link: the PDF is the issued copy.
- **A second copy would drift.** Storing a Word version per issue (the alternative) would need storage and a second thing kept in step with the PDF; a working copy that is thrown away avoids that. Because it follows the booking as it is now, a download can show a hotel's new phone number before anyone issues the documents again.
- A trip with many pictures makes a larger file; each is shown at most 210 by 150 pixels, three to a row.
