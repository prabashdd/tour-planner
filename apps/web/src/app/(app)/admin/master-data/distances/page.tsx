import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Button } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { distanceKm, listDefaultDistances, listDestinations, listDistances, lookupDistance } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { deleteDistanceAction, setRoadDistanceAction } from "./actions";
import { DefaultDistancesCard } from "./default-distances-card";

export const metadata: Metadata = { title: "Distances" };
const BASE = "/admin/master-data/distances";

export default async function DistancesPage({ searchParams }: PageProps<"/admin/master-data/distances">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const from = numParam(sp.from);
  const to = numParam(sp.to);
  const destinationId = numParam(sp.destinationId);
  const scopeParam = one(sp.scope);
  const scope = scopeParam === "road" || scopeParam === "suspect" ? scopeParam : "all";
  const page = numParam(sp.page) ?? 1;

  const [destinations, list, defaults] = await Promise.all([listDestinations(), listDistances({ destinationId, scope, page }), listDefaultDistances()]);
  const defaultId = numParam(sp.dd);
  const pair = from && to ? await Promise.all([lookupDistance(from, to), distanceKm(from, to)]) : null;
  const name = (id: number) => destinations.find((d) => d.id === id)?.name ?? `#${id}`;
  const options = destinations.map((d) => ({ value: String(d.id), label: d.name }));
  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
  const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";
  const back = new URLSearchParams({ ...(from ? { from: String(from) } : {}), ...(to ? { to: String(to) } : {}) }).toString();

  return (
    <>
      <PageHeader title="Distances" description="Road distance between places, used to cost mileage. A road distance entered by hand wins over the computed one; rows flagged suspect (a place to itself, zero or negative km) are never used." />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Road distance saved.</Alert>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Look up a pair of places">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <label className={label}>
              From
              <select name="from" defaultValue={from ?? ""} className={`${select} w-48 normal-case tracking-normal`}>
                <option value="">Choose…</option>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              To
              <select name="to" defaultValue={to ?? ""} className={`${select} w-48 normal-case tracking-normal`}>
                <option value="">Choose…</option>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" variant="secondary">
              Look up
            </Button>
          </form>

          {pair ? (
            <div className="mt-5 flex flex-col gap-3 text-sm">
              <p>
                <strong>
                  {name(from!)} to {name(to!)}:
                </strong>{" "}
                {pair[1] ? (
                  <>
                    pricing uses <strong>{pair[1].km} km</strong> ({pair[1].routeType === "ROAD" ? "entered road distance" : "computed"}
                    {pair[1].durationMinutes ? `, ${Math.floor(pair[1].durationMinutes / 60)} h ${pair[1].durationMinutes % 60} min` : ""}).
                  </>
                ) : (
                  <span className="text-brand-ink">no usable distance. Enter one below.</span>
                )}
              </p>
              {pair[0].length ? (
                <TableWrap>
                  <thead>
                    <tr>
                      <th className={TH}>Direction</th>
                      <th className={TH}>Type</th>
                      <th className={TH}>Km</th>
                      <th className={TH}>Note</th>
                      {canWrite ? <th className={TH} /> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {pair[0].map((r) => (
                      <tr key={r.id}>
                        <td className={TD}>
                          {r.from} to {r.to}
                        </td>
                        <td className={TD}>{r.routeType === "ROAD" ? "Road (entered)" : "Computed"}</td>
                        <td className={TD}>{r.km}</td>
                        <td className={TD}>{r.suspect ? <StatusBadge status="review" label="Suspect: ignored" /> : ""}</td>
                        {canWrite && (r.routeType === "ROAD" || r.suspect) ? (
                          <td className={TD}>
                            <form action={deleteDistanceAction}>
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="back" value={back} />
                              <button type="submit" className="font-semibold text-link hover:text-link-hover">
                                Delete
                              </button>
                            </form>
                          </td>
                        ) : canWrite ? (
                          <td className={TD} />
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              ) : null}
            </div>
          ) : null}
        </Card>

        {canWrite ? (
          <Card title="Enter a road distance" description="Replaces any earlier road distance for the pair, in either direction.">
            <ManagedForm
              action={setRoadDistanceAction}
              values={{ fromId: from ?? "", toId: to ?? "" }}
              fields={[
                { kind: "select", name: "fromId", label: "From", required: true, blankLabel: "Choose…", options },
                { kind: "select", name: "toId", label: "To", required: true, blankLabel: "Choose…", options },
                { kind: "number", name: "km", label: "Distance (km)", required: true, placeholder: "135.5" },
                { kind: "number", name: "minutes", label: "Driving time (minutes)", hint: "Optional", inputMode: "numeric" },
              ]}
              submitLabel="Save road distance"
            />
          </Card>
        ) : null}
      </div>

      <DefaultDistancesCard items={defaults} canWrite={canWrite} editing={defaultId ? (defaults.find((d) => d.id === defaultId) ?? null) : null} creating={one(sp.newDd) === "1"} />

      <h2 className="mb-3 mt-8 text-lg font-extrabold">All distances</h2>
      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className={label}>
          Place
          <select name="destinationId" defaultValue={destinationId ?? ""} className={`${select} w-56 normal-case tracking-normal`}>
            <option value="">All places</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Show
          <select name="scope" defaultValue={scope} className={`${select} normal-case tracking-normal`}>
            <option value="all">Everything</option>
            <option value="road">Entered road distances</option>
            <option value="suspect">Suspect rows only</option>
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href={BASE} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>
      {list.items.length === 0 ? (
        <EmptyState title="No distances match" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>From</th>
              <th className={TH}>To</th>
              <th className={TH}>Type</th>
              <th className={TH}>Km</th>
              <th className={TH}>Time</th>
              <th className={TH}>Note</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((r) => (
              <tr key={r.id}>
                <td className={TD}>{r.from}</td>
                <td className={TD}>{r.to}</td>
                <td className={TD}>{r.routeType === "ROAD" ? "Road (entered)" : "Computed"}</td>
                <td className={TD}>{r.km}</td>
                <td className={TD}>{r.minutes ? `${Math.floor(r.minutes / 60)} h ${r.minutes % 60} min` : <span className="text-muted">-</span>}</td>
                <td className={TD}>
                  {r.suspect ? <StatusBadge status="review" label="Suspect: ignored" /> : null}{" "}
                  <Link href={`${BASE}?from=${r.fromId}&to=${r.toId}`} className="text-sm font-semibold text-link hover:text-link-hover">
                    Open pair
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath={BASE} params={{ destinationId: destinationId ? String(destinationId) : undefined, scope: scope === "all" ? undefined : scope }} page={list.page} pageSize={list.pageSize} total={list.total} />
    </>
  );
}
