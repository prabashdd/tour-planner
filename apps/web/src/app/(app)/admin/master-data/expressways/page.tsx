import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/field";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import {
  expresswayTollSummary,
  getExpressway,
  getExpresswayTrip,
  listExpresswayCategories,
  listExpresswayTrips,
  listExpressways,
  listInterchanges,
} from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { deleteExpresswayTripAction, markTripsCheckedAction, saveExpresswayAction, saveExpresswayCategoryAction, saveExpresswayTripAction } from "./actions";

export const metadata: Metadata = { title: "Expressways" };
const BASE = "/admin/master-data/expressways";
const rs = (n: number | null) => (n === null ? "-" : `Rs. ${n.toLocaleString("en-US")}`);
const minutes = (m: number | null) => (m === null ? "-" : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

export default async function ExpresswaysPage({ searchParams }: PageProps<"/admin/master-data/expressways">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const entrance = one(sp.entrance);
  const exit = one(sp.exit);
  const verified = one(sp.checked) === "yes" || one(sp.checked) === "no" ? (one(sp.checked) as "yes" | "no") : undefined;
  const page = numParam(sp.page) ?? 1;
  const roadParam = one(sp.road);
  const categoryId = numParam(sp.category);
  const tripParam = one(sp.trip);

  const [roads, categories, summary, interchanges, trips, road, trip] = await Promise.all([
    listExpressways(),
    listExpresswayCategories(),
    expresswayTollSummary(),
    listInterchanges(),
    listExpresswayTrips({ entrance, exit, verified, page }),
    roadParam && roadParam !== "new" ? getExpressway(Number(roadParam)) : Promise.resolve(null),
    tripParam && tripParam !== "new" ? getExpresswayTrip(Number(tripParam)) : Promise.resolve(null),
  ]);
  const category = categoryId ? categories.find((c) => c.id === categoryId) : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm normal-case tracking-normal";
  const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";
  const filterParams = { entrance, exit, checked: verified };
  const keep = new URLSearchParams(Object.entries(filterParams).filter((e): e is [string, string] => !!e[1])).toString();
  const back = keep ? `${BASE}?${keep}#tolls` : `${BASE}#tolls`;
  const cats = categories.map((c) => `Category ${String(c.category).padStart(2, "0")}`);

  return (
    <>
      <PageHeader
        title="Expressways"
        description="The expressways of Sri Lanka, the vehicle categories they charge by, and the toll for a journey from one interchange to another. Reference data: nothing is priced from it yet."
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {canWrite && (roadParam === "new" || road) ? (
        <div className="mb-6">
          <Card title={road ? `Edit ${road.code}` : "New expressway"}>
            <ManagedForm
              action={saveExpresswayAction}
              hidden={road ? { id: road.id } : {}}
              cancelHref={BASE}
              values={road ? { code: road.code, name: road.name, lengthKm: Number(road.lengthKm), northernEnd: road.northernEnd, southernEnd: road.southernEnd, active: road.active } : { active: true }}
              fields={[
                { kind: "text", name: "code", label: "Number", required: true, placeholder: "E05", hint: "E and two digits" },
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "text", name: "lengthKm", label: "Length (km)", required: true, inputMode: "decimal", placeholder: "25.8" },
                { kind: "text", name: "northernEnd", label: "Northern end", required: true },
                { kind: "text", name: "southernEnd", label: "Southern end", required: true },
                { kind: "checkbox", name: "active", label: "In use" },
              ]}
            />
          </Card>
        </div>
      ) : null}
      <div className="mb-6">
        <Card title="Expressways" description="The roads, as listed by the Road Development Authority.">
          {canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?road=new`} variant="secondary">
                New expressway
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>No</th>
                <th className={TH}>Name</th>
                <th className={TH}>Length</th>
                <th className={TH}>Northern end</th>
                <th className={TH}>Southern end</th>
                <th className={TH}>Status</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {roads.map((e) => (
                <tr key={e.id}>
                  <td className={TD}>
                    <strong>{e.code}</strong>
                  </td>
                  <td className={TD}>{e.name}</td>
                  <td className={TD}>{Number(e.lengthKm)} km</td>
                  <td className={TD}>{e.northernEnd}</td>
                  <td className={TD}>{e.southernEnd}</td>
                  <td className={TD}>{e.active ? <StatusBadge status="confirmed" label="In use" /> : <StatusBadge status="draft" label="Not in use" />}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?road=${e.id}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      {canWrite && category ? (
        <div className="mb-6">
          <Card title={`Edit Category ${String(category.category).padStart(2, "0")}`} description="The category number is fixed; the words can change.">
            <ManagedForm
              action={saveExpresswayCategoryAction}
              hidden={{ id: category.id }}
              cancelHref={BASE}
              values={{ name: category.name, description: category.description }}
              fields={[
                { kind: "text", name: "name", label: "Vehicles", required: true },
                { kind: "text", name: "description", label: "Axles and wheels", hint: "What puts a vehicle in this category" },
              ]}
            />
          </Card>
        </div>
      ) : null}
      <div className="mb-6">
        <Card title="Vehicle categories" description="The expressways charge by these. The fleet's vehicle types are not linked to them yet.">
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Category</th>
                <th className={TH}>Vehicles</th>
                <th className={TH}>Axles and wheels</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <td className={TD}>Category {String(c.category).padStart(2, "0")}</td>
                  <td className={TD}>{c.name}</td>
                  <td className={TD}>{c.description}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?category=${c.id}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      <div id="tolls" />
      {canWrite && (tripParam === "new" || trip) ? (
        <div className="mb-6">
          <Card title={trip ? `Edit ${trip.entrance} to ${trip.exit}` : "New journey"} description="A journey from one interchange to another. The way back is its own journey.">
            <ManagedForm
              action={saveExpresswayTripAction}
              hidden={trip ? { id: trip.id } : {}}
              cancelHref={back}
              values={
                trip
                  ? { entrance: trip.entrance, exit: trip.exit, distanceKm: trip.distanceKm, travelMinutes: trip.travelMinutes, fee1: trip.fees[0], fee2: trip.fees[1], fee3: trip.fees[2], source: trip.source, retrievedOn: trip.retrievedOn, verified: trip.verified }
                  : { entrance: entrance ?? "", exit: exit ?? "", source: "Road Development Authority gazette", retrievedOn: today, verified: false }
              }
              fields={[
                { kind: "text", name: "entrance", label: "Entrance", required: true, hint: "The interchange name, as in the list below" },
                { kind: "text", name: "exit", label: "Exit", required: true },
                { kind: "text", name: "fee1", label: `${cats[0] ?? "Category 01"} toll (Rs.)`, required: true, inputMode: "decimal" },
                { kind: "text", name: "fee2", label: `${cats[1] ?? "Category 02"} toll (Rs.)`, required: true, inputMode: "decimal" },
                { kind: "text", name: "fee3", label: `${cats[2] ?? "Category 03"} toll (Rs.)`, required: true, inputMode: "decimal" },
                { kind: "text", name: "distanceKm", label: "Distance (km)", inputMode: "decimal" },
                { kind: "text", name: "travelMinutes", label: "Driving time (minutes)", inputMode: "numeric" },
                { kind: "text", name: "source", label: "Where the figures come from", required: true, wide: true },
                { kind: "date", name: "retrievedOn", label: "Date of the figures", required: true },
                { kind: "checkbox", name: "verified", label: "Checked against the Road Development Authority's gazette" },
              ]}
            />
            {trip ? (
              <div className="mt-4 border-t border-line pt-4">
                <ActionForm action={deleteExpresswayTripAction} className="flex items-center gap-3">
                  <input type="hidden" name="id" value={trip.id} />
                  <SubmitButton variant="ghost" pendingLabel="Deleting…">
                    Delete this journey
                  </SubmitButton>
                  <span className="text-xs text-muted">Removes the journey and its three tolls. Recorded in the audit log.</span>
                </ActionForm>
              </div>
            ) : null}
          </Card>
        </div>
      ) : null}

      <Card title="Tolls" description="The toll for each journey, for each vehicle category.">
        <p className="mb-4 text-sm text-ink-2">
          {summary.trips.toLocaleString("en-US")} journeys between {summary.interchanges.length} interchanges.{" "}
          {summary.trips === 0
            ? "None held yet."
            : summary.verified === summary.trips
              ? "All checked against the gazette."
              : `${summary.verified.toLocaleString("en-US")} checked against the Road Development Authority's gazette; the first load was read from ${summary.source ?? "another site"} on ${summary.retrievedOn}, so check a toll before quoting from it.`}
        </p>
        <form method="get" action={BASE} className="mb-5 flex flex-wrap items-end gap-3">
          <label className={label}>
            Entrance
            <select name="entrance" defaultValue={entrance ?? ""} className={select}>
              <option value="">Any</option>
              {interchanges.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Exit
            <select name="exit" defaultValue={exit ?? ""} className={select}>
              <option value="">Any</option>
              {interchanges.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Checked
            <select name="checked" defaultValue={verified ?? ""} className={select}>
              <option value="">Either</option>
              <option value="yes">Checked</option>
              <option value="no">Not checked yet</option>
            </select>
          </label>
          <Button type="submit" variant="secondary">
            Filter
          </Button>
          <Link href={`${BASE}#tolls`} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
            Clear
          </Link>
          {canWrite ? (
            <LinkButton href={`${BASE}?${new URLSearchParams({ ...(keep ? Object.fromEntries(new URLSearchParams(keep)) : {}), trip: "new" }).toString()}#tolls`} variant="secondary">
              New journey
            </LinkButton>
          ) : null}
        </form>

        {canWrite && (entrance || exit) && trips.total > 0 ? (
          <div className="mb-5 rounded-lg border border-line bg-page p-4">
            <ActionForm action={markTripsCheckedAction} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="entrance" value={entrance ?? ""} />
              <input type="hidden" name="exit" value={exit ?? ""} />
              <input type="hidden" name="mode" value="check" />
              <div className="min-w-72 flex-1">
                <TextField label={`Mark the journeys for ${[entrance && `entrance ${entrance}`, exit && `exit ${exit}`].filter(Boolean).join(" and ")} as checked`} name="source" defaultValue="Road Development Authority gazette" hint="Say which gazette or notice you checked them against" required />
              </div>
              <SubmitButton variant="secondary" pendingLabel="Marking…">
                Mark as checked
              </SubmitButton>
            </ActionForm>
          </div>
        ) : null}

        {trips.items.length === 0 ? (
          <EmptyState title="No journeys">No journey matches. Clear the filter, or use New journey to add one.</EmptyState>
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Entrance</th>
                <th className={TH}>Exit</th>
                {cats.map((c) => (
                  <th key={c} className={`${TH} text-right`}>
                    {c}
                  </th>
                ))}
                <th className={TH}>Distance</th>
                <th className={TH}>Time</th>
                <th className={TH}>Status</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {trips.items.map((x) => (
                <tr key={x.id} className="hover:bg-page">
                  <td className={TD}>{x.entrance}</td>
                  <td className={TD}>{x.exit}</td>
                  {x.fees.map((f, i) => (
                    <td key={i} className={`${TD} text-right tabular-nums`}>
                      {rs(f)}
                    </td>
                  ))}
                  <td className={TD}>{x.distanceKm === null ? "-" : `${x.distanceKm} km`}</td>
                  <td className={TD}>{minutes(x.travelMinutes)}</td>
                  <td className={TD}>{x.verified ? <StatusBadge status="confirmed" label="Checked" /> : <StatusBadge status="review" label="Not checked" />}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?${new URLSearchParams({ ...(keep ? Object.fromEntries(new URLSearchParams(keep)) : {}), trip: String(x.id) }).toString()}#tolls`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        <Pagination basePath={BASE} params={{ entrance, exit, checked: verified }} page={trips.page} pageSize={trips.pageSize} total={trips.total} />
        {interchanges.length ? <p className="mt-3 text-xs text-muted">Interchanges: {interchanges.join(", ")}.</p> : null}
      </Card>
    </>
  );
}
