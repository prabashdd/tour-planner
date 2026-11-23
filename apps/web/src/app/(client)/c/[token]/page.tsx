import { Card } from "@/components/ui/layout";
import { viewSharedItinerary, type HotelPhotos } from "@/modules/booking/server";
import { clientIp } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { ItineraryView, shortDate } from "../../../(app)/quotations/_components/quote-view";

/**
 * FR-14.1: the client's read-only itinerary, reached by a link, with no login. Prices are never shown. A link that is unknown, switched off
 * or whose quotation is no longer on offer all give the same "not available" message.
 */
/** Up to three pictures of a hotel; when they are Google's, the photographer is credited as Google asks. */
function HotelPhotoRow({ token, hotel, found }: { token: string; hotel: string; found: HotelPhotos }) {
  const credits = [...new Set(found.photos.map((p) => p.author).filter(Boolean))];
  return (
    <div className="mt-2 w-full">
      <div className="flex gap-2 overflow-x-auto">
        {found.photos.map((_, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- passed through our own route from Google or the database; never saved
          <img key={i} src={`/c/${token}/photo?p=${found.propertyId}&i=${i}`} alt={`${hotel}, photo ${i + 1}`} loading="lazy" width={240} height={160} className="h-32 w-48 shrink-0 rounded-md border border-line object-cover" />
        ))}
      </div>
      {found.source === "GOOGLE" ? <p className="mt-1 text-xs text-muted">Photos from Google Maps{credits.length ? `, by ${credits.join(", ")}` : ""}.</p> : null}
    </div>
  );
}

// @public-route (the unguessable token in the address is the credential; see ADR 0012)
export default async function ClientItineraryPage({ params }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const result = await viewSharedItinerary(token, await clientIp());
  if (!result.ok) {
    if (result.reason === "limited") return <p className="text-sm text-muted">Too many requests. Please wait a minute and try again.</p>;
    return (
      <Card title="This link is not available">
        <p className="text-sm leading-6 text-ink-2">The link may have been switched off, or may not be complete. Please ask your travel agent to send it again.</p>
      </Card>
    );
  }
  const it = result.itinerary;
  const photosOf = new Map(result.photos.map((p) => [p.propertyId, p]));
  const [company, phone, email] = await Promise.all([getSetting("company.name"), getSetting("company.phone"), getSetting("company.email")]);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{it.clientName || "Your trip to Sri Lanka"}</h1>
        <p className="mt-1.5 text-sm text-muted">
          {it.startDate && it.endDate ? `${shortDate(it.startDate)} to ${shortDate(it.endDate)}${it.nights !== null ? ` · ${it.nights} nights` : ""} · ` : ""}
          {it.guests}
        </p>
      </div>

      {it.hotels.length ? (
        <Card title="Where you stay">
          <ul className="flex flex-col gap-3 text-sm">
            {it.hotels.map((h) => (
              <li key={`${h.checkIn}-${h.property}`} className="flex flex-wrap justify-between gap-x-4">
                <span>
                  <span className="font-semibold">{h.property}</span>, {h.destination}
                  <span className="block text-xs text-muted">{h.roomType}</span>
                </span>
                <span className="text-muted">
                  {shortDate(h.checkIn)} to {shortDate(h.checkOut)} ({h.nights} night{h.nights === 1 ? "" : "s"})
                </span>
                {h.propertyId && photosOf.get(h.propertyId) ? (
                  <HotelPhotoRow token={token} hotel={h.property} found={photosOf.get(h.propertyId)!} />
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {result.written?.intro ? <p className="text-base leading-7 text-ink-2">{result.written.intro}</p> : null}

      <section aria-labelledby="days" className="flex flex-col gap-3">
        <h2 id="days" className="text-lg font-extrabold">
          Day by day
        </h2>
        <ItineraryView days={it.days} details written={result.written} />
      </section>

      {result.written?.closing ? <p className="text-base leading-7 text-ink-2">{result.written.closing}</p> : null}

      <p className="border-t border-line pt-4 text-xs text-muted">
        This is your planned itinerary. Timings are approximate and may change on the day.
        {` Questions? Contact ${String(company)}${phone ? ` on ${String(phone)}` : ""}${email ? ` or ${String(email)}` : ""}.`}
      </p>
    </div>
  );
}
