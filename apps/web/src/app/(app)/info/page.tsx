import type { Metadata } from "next";
import Link from "next/link";
import { Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { activityDirectory, destinationDirectory, guideDirectory, hotelDirectory, INFO_CATEGORIES, listDestinations, publishedInfoArticles, transportDirectory } from "@/modules/masterdata/server";

export const metadata: Metadata = { title: "Info" };

const TABS = [
  { id: "articles", label: "Articles" },
  { id: "destinations", label: "Destinations" },
  { id: "hotels", label: "Hotels" },
  { id: "activities", label: "Activities" },
  { id: "transport", label: "Transport" },
  { id: "guides", label: "Guides" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const CATEGORY_LABEL: Record<string, string> = {
  GENERAL: "General",
  DESTINATION: "Destinations",
  HOTEL: "Hotels",
  ACTIVITY: "Activities",
  TRANSPORT: "Transport",
  GUIDE: "Guides",
  TRAVEL_TIP: "Travel tips",
  VISA: "Visa",
  WEATHER: "Weather",
};

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);
const control = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
const prettyType = (type: string) => type.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** FR-16.1: reference information for Agents: articles Head Office publishes, and directories of destinations, hotels, activities, transport and guides. */
export default async function InfoPage({ searchParams }: PageProps<"/info">) {
  const actor = await requirePagePermission(PERMISSIONS.INFO_VIEW);
  // The guides directory is for Managers and Head Office: an Agent does not see the tab, and the address falls back to Articles.
  const tabs = TABS.filter((x) => x.id !== "guides" || actor.role !== "AGENT");
  const sp = await searchParams;
  const tab: Tab = tabs.some((x) => x.id === one(sp.tab)) ? (one(sp.tab) as Tab) : "articles";
  const q = one(sp.q);
  const destination = Number(one(sp.destination)) || undefined;
  const category = INFO_CATEGORIES.find((c) => c === one(sp.category));
  const destinations = await listDestinations();
  const withDestination = tab === "articles" || tab === "hotels" || tab === "activities";

  return (
    <>
      <PageHeader title="Info" description={`Reference information for planning: destinations, hotels, activities, transport, ${actor.role === "AGENT" ? "" : "guides, "}travel tips, visa and weather.`} />
      <nav aria-label="Info sections" className="mb-4 flex flex-wrap gap-2">
        {tabs.map((x) => (
          <Link
            key={x.id}
            href={`/info?tab=${x.id}`}
            aria-current={x.id === tab ? "page" : undefined}
            className={`inline-flex h-10 items-center rounded-md border px-4 text-sm font-semibold ${x.id === tab ? "border-brand bg-brand text-white" : "border-line-input bg-surface text-ink-2 hover:bg-brand-tint hover:text-brand-ink"}`}
          >
            {x.label}
          </Link>
        ))}
      </nav>

      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value={tab} />
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Search
          <input name="q" defaultValue={q ?? ""} placeholder="Name or word" className={`${control} w-56`} />
        </label>
        {withDestination ? (
          <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
            Destination
            <select name="destination" defaultValue={destination ? String(destination) : ""} className={control}>
              <option value="">All</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {tab === "articles" ? (
          <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
            Topic
            <select name="category" defaultValue={category ?? ""} className={control}>
              <option value="">All</option>
              {INFO_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c] ?? c}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="submit" className="inline-flex h-11 items-center rounded-md border border-line-input bg-surface px-5 text-sm font-semibold hover:bg-brand-tint hover:text-brand-ink">
          Search
        </button>
        <Link href={`/info?tab=${tab}`} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>

      {tab === "articles" ? <Articles q={q} category={category} destinationId={destination} /> : null}
      {tab === "destinations" ? <Destinations q={q} /> : null}
      {tab === "hotels" ? <Hotels q={q} destinationId={destination} /> : null}
      {tab === "activities" ? <Activities q={q} destinationId={destination} /> : null}
      {tab === "transport" ? <Transport /> : null}
      {tab === "guides" ? <Guides q={q} /> : null}
    </>
  );
}

async function Articles({ q, category, destinationId }: { q?: string; category?: string; destinationId?: number }) {
  const articles = await publishedInfoArticles({ q, category, destinationId });
  if (!articles.length) return <EmptyState title="No articles found">Try another word, or clear the filters.</EmptyState>;
  return (
    <ul className="flex max-w-3xl flex-col gap-4">
      {articles.map((a) => (
        <li key={a.id}>
          <Card title={a.title} description={`${CATEGORY_LABEL[a.category] ?? a.category}${a.destinationName ? ` · ${a.destinationName}` : ""}`}>
            <div className="whitespace-pre-line text-sm leading-6 text-ink-2">{a.body}</div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

async function Destinations({ q }: { q?: string }) {
  const rows = await destinationDirectory({ q });
  if (!rows.length) return <EmptyState title="No destinations found" />;
  return (
    <TableWrap>
      <thead>
        <tr>
          <th className={TH}>Destination</th>
          <th className={TH}>Region</th>
          <th className={`${TH} text-right`}>Hotels</th>
          <th className={`${TH} text-right`}>Activities</th>
          <th className={`${TH} text-right`}>Articles</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d) => (
          <tr key={d.id}>
            <td className={`${TD} font-semibold`}>{d.name}</td>
            <td className={TD}>{d.region ?? "—"}</td>
            <td className={`${TD} text-right tabular-nums`}>{d.hotels ? <Link className="font-semibold text-link hover:text-link-hover" href={`/info?tab=hotels&destination=${d.id}`}>{d.hotels}</Link> : 0}</td>
            <td className={`${TD} text-right tabular-nums`}>{d.activities ? <Link className="font-semibold text-link hover:text-link-hover" href={`/info?tab=activities&destination=${d.id}`}>{d.activities}</Link> : 0}</td>
            <td className={`${TD} text-right tabular-nums`}>{d.articles ? <Link className="font-semibold text-link hover:text-link-hover" href={`/info?tab=articles&destination=${d.id}`}>{d.articles}</Link> : 0}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

async function Hotels({ q, destinationId }: { q?: string; destinationId?: number }) {
  const rows = await hotelDirectory({ q, destinationId });
  if (!rows.length) return <EmptyState title="No hotels found" />;
  return (
    <TableWrap>
      <thead>
        <tr>
          <th className={TH}>Hotel</th>
          <th className={TH}>Destination</th>
          <th className={TH}>Check-in / out</th>
          <th className={TH}>Contact</th>
          <th className={TH}>Notes</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((h) => (
          <tr key={h.id}>
            <td className={TD}>
              <div className="font-semibold">{h.name}</div>
              {h.stars ? <div className="text-xs text-muted">{h.stars}-star</div> : null}
            </td>
            <td className={TD}>{h.destination}</td>
            <td className={`${TD} whitespace-nowrap`}>{h.checkIn || h.checkOut ? `${h.checkIn ?? "?"} / ${h.checkOut ?? "?"}` : "—"}</td>
            <td className={TD}>
              {h.phone ? <div>{h.phone}</div> : null}
              {h.website ? <div className="max-w-[14rem] truncate text-xs text-muted">{h.website}</div> : null}
              {!h.phone && !h.website ? "—" : null}
            </td>
            <td className={`${TD} text-xs text-muted`}>
              {[h.babyCot ? `Baby cot: ${prettyType(h.babyCot).toLowerCase()}` : "", h.extraBeds ? `Extra beds: ${prettyType(h.extraBeds).toLowerCase()}` : "", h.notes ?? ""].filter(Boolean).join(" · ") || "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

async function Activities({ q, destinationId }: { q?: string; destinationId?: number }) {
  const rows = await activityDirectory({ q, destinationId });
  if (!rows.length) return <EmptyState title="No activities found" />;
  return (
    <TableWrap>
      <thead>
        <tr>
          <th className={TH}>Activity</th>
          <th className={TH}>Destination</th>
          <th className={TH}>Time on site</th>
          <th className={TH}>Notes</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id}>
            <td className={`${TD} font-semibold`}>{a.name}</td>
            <td className={TD}>{a.destination}</td>
            <td className={TD}>{a.visitMinutes >= 60 ? `${Math.floor(a.visitMinutes / 60)} h${a.visitMinutes % 60 ? ` ${a.visitMinutes % 60} min` : ""}` : `${a.visitMinutes} min`}</td>
            <td className={`${TD} text-xs text-muted`}>{[a.safari ? "Safari (jeeps)" : "", a.tukTuk ? "Tuk Tuk transfer to decide" : ""].filter(Boolean).join(" · ") || "—"}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

async function Transport() {
  const rows = await transportDirectory();
  if (!rows.length) return <EmptyState title="No vehicle types yet" />;
  return (
    <TableWrap>
      <thead>
        <tr>
          <th className={TH}>Vehicle</th>
          <th className={`${TH} text-right`}>Seats</th>
          <th className={TH}>Guide</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((v) => (
          <tr key={v.id}>
            <td className={`${TD} font-semibold`}>{v.name}</td>
            <td className={`${TD} text-right tabular-nums`}>
              {v.minCapacity} to {v.maxCapacity}
            </td>
            <td className={TD}>{v.nationalGuideCompulsory ? "A Driver + National Guide is compulsory" : "A Driver or a Chauffeur Guide may do; a Driver + National Guide is optional"}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

async function Guides({ q }: { q?: string }) {
  const rows = await guideDirectory({ q });
  if (!rows.length) return <EmptyState title="No guides found" />;
  return (
    <TableWrap>
      <thead>
        <tr>
          <th className={TH}>Guide</th>
          <th className={TH}>Type</th>
          <th className={TH}>Town</th>
          <th className={TH}>Languages</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((g) => (
          <tr key={g.id}>
            <td className={`${TD} font-semibold`}>{g.name}</td>
            <td className={TD}>{prettyType(g.type)}</td>
            <td className={TD}>{g.town ?? "—"}</td>
            <td className={TD}>{g.languages.join(", ") || "—"}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
