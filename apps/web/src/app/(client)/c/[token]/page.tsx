import { Card } from "@/components/ui/layout";
import { viewSharedItinerary } from "@/modules/booking/server";
import { clientIp } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { ItineraryView, shortDate } from "../../../(app)/quotations/_components/quote-view";

/**
 * FR-14.1: the client's read-only itinerary, reached by a link, with no login. Prices are never shown. A link that is unknown, switched off
 * or whose quotation is no longer on offer all give the same "not available" message.
 */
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
  // the pictures Head Office uploaded for the trip, each loaded through this link's own route
  const src = (imageId: number) => `/c/${token}/image/${imageId}`;
  const dayPictures = Object.fromEntries(Object.entries(result.pictures.days).map(([day, list]) => [Number(day), list.map((p) => ({ src: src(p.imageId), label: p.label }))]));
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
        <ItineraryView days={it.days} details showTimes={false} written={result.written} pictures={dayPictures} />
      </section>

      {result.pictures.vehicle ? (
        <Card title="Your vehicle">
          <figure className="w-72 max-w-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route from file storage, already resized */}
            <img src={src(result.pictures.vehicle.imageId)} alt={result.pictures.vehicle.label} loading="lazy" width={288} height={192} className="h-48 w-72 max-w-full rounded-md border border-line object-cover" />
            <figcaption className="mt-1 text-xs text-muted">{result.pictures.vehicle.label}</figcaption>
          </figure>
        </Card>
      ) : null}

      {result.written?.closing ? <p className="text-base leading-7 text-ink-2">{result.written.closing}</p> : null}

      <p className="border-t border-line pt-4 text-xs text-muted">
        This is your planned itinerary. Timings are approximate and may change on the day.
        {` Questions? Contact ${String(company)}${phone ? ` on ${String(phone)}` : ""}${email ? ` or ${String(email)}` : ""}.`}
      </p>
    </div>
  );
}
