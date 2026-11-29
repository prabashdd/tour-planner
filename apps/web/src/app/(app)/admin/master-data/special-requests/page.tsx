import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { SPECIAL_EVENTS, SPECIAL_EVENT_NAME, type SpecialEventCode, type SpecialVenue } from "@/modules/masterdata";
import { getSpecialRate, listDestinations, listSpecialItems, listSpecialRates, venueOptions } from "@/modules/masterdata/server";
import { formatUsd } from "@/modules/shared";
import { numParam, one, SubNav } from "../ui";
import { deleteSpecialRateAction, saveSpecialItemAction, saveSpecialRateAction } from "./actions";

export const metadata: Metadata = { title: "Special requests" };
const BASE = "/admin/master-data/special-requests";
const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";
const eventCode = (v: string | undefined): SpecialEventCode | undefined => SPECIAL_EVENTS.find((e) => e.code === v)?.code;
const eventNames = (codes: string[]) => codes.map((c) => SPECIAL_EVENT_NAME[c as SpecialEventCode] ?? c).join(", ");

export default async function SpecialRequestsPage({ searchParams }: PageProps<"/admin/master-data/special-requests">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const event = eventCode(one(sp.event));
  const q = one(sp.q);
  const page = numParam(sp.page) ?? 1;
  const itemId = numParam(sp.item);
  const newItem = one(sp.newItem) === "1";
  const rateId = numParam(sp.rate);
  const newRate = one(sp.newRate) === "1";
  const venueParam: SpecialVenue = one(sp.venue) === "RESTAURANT" ? "RESTAURANT" : "HOTEL";
  const destParam = numParam(sp.dest);

  const [items, destinations, rates, editingRate] = await Promise.all([listSpecialItems(), listDestinations(), listSpecialRates({ eventCode: event, q, page }), rateId ? getSpecialRate(rateId) : Promise.resolve(null)]);
  const editingItem = itemId ? items.find((i) => i.id === itemId) ?? null : null;
  const addOns = items.filter((i) => i.kind === "ADDON");
  // the hotel or restaurant choice for the rate form: the destination first (a GET form), then its hotels or restaurants
  const rateVenue = editingRate?.venue ?? venueParam;
  const rateDest = editingRate?.destinationId ?? destParam ?? null;
  const venues = rateDest ? await venueOptions(rateVenue, rateDest) : [];

  return (
    <>
      <PageHeader title="Special requests" description="What a conference or gala dinner includes and the add-ons to it, and what each hotel or restaurant charges. Groups of 11 or more can add them to a quotation (Extras & Specials step)." />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      <div className="mb-6">
        <Card
          title="What each event includes, and its add-ons"
          description="An included item is part of the package; an add-on is chosen on top and priced on its own. Switch an item off to stop offering it; quotations that already have it keep it."
        >
          {canWrite && (newItem || editingItem) ? (
            <div className="mb-5 rounded-lg border border-line p-4">
              <ManagedForm
                action={saveSpecialItemAction}
                hidden={editingItem ? { id: editingItem.id } : {}}
                cancelHref={BASE}
                values={editingItem ? { name: editingItem.name, kind: editingItem.kind, events: editingItem.events, sort: editingItem.sort, active: editingItem.active } : { kind: "ADDON", sort: 0, active: true }}
                fields={[
                  { kind: "text", name: "name", label: "Name", required: true },
                  {
                    kind: "select",
                    name: "kind",
                    label: "What it is",
                    required: true,
                    options: [
                      { value: "INCLUDE", label: "Included in the package" },
                      { value: "ADDON", label: "An add-on" },
                    ],
                  },
                  { kind: "checks", name: "events", label: "Offered with", options: SPECIAL_EVENTS.map((e) => ({ value: e.code, label: e.name })) },
                  { kind: "number", name: "sort", label: "Order in the list", step: "1" },
                  { kind: "checkbox", name: "active", label: "Offered" },
                ]}
              />
            </div>
          ) : canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?newItem=1`} variant="secondary">
                New item
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Item</th>
                <th className={TH}>What it is</th>
                <th className={TH}>Offered with</th>
                <th className={TH}>Status</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="hover:bg-page">
                  <td className={TD}>
                    <strong>{i.name}</strong>
                  </td>
                  <td className={TD}>{i.kind === "INCLUDE" ? "Included" : "Add-on"}</td>
                  <td className={TD}>{eventNames(i.events)}</td>
                  <td className={TD}>{i.active ? <StatusBadge status="confirmed" label="Offered" /> : <StatusBadge status="draft" label="Switched off" />}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?item=${i.id}`} className="font-semibold text-link hover:text-link-hover">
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

      <div id="rates" />
      <Card title="Rates" description="What a hotel or restaurant charges, in US dollars. The package is charged per person (adults and kids, infants free) or once for the event; an add-on is charged once for the event or per person.">
        {canWrite && (newRate || editingRate) ? (
          <div className="mb-5 rounded-lg border border-line p-4">
            {!editingRate && !rateDest ? (
              <form method="get" className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="newRate" value="1" />
                <label className={label}>
                  Held at
                  <select name="venue" defaultValue={venueParam} className={`${select} normal-case tracking-normal`}>
                    <option value="HOTEL">A hotel</option>
                    <option value="RESTAURANT">A restaurant (gala dinner only)</option>
                  </select>
                </label>
                <label className={label}>
                  Destination
                  <select name="dest" defaultValue="" required className={`${select} normal-case tracking-normal`}>
                    <option value="">Choose…</option>
                    {destinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button type="submit" variant="secondary">
                  Continue
                </Button>
                <Link href={`${BASE}#rates`} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
                  Cancel
                </Link>
              </form>
            ) : (
              <ManagedForm
                action={saveSpecialRateAction}
                hidden={{ ...(editingRate ? { id: editingRate.id } : {}), venue: rateVenue }}
                cancelHref={`${BASE}#rates`}
                values={
                  editingRate
                    ? { eventCode: editingRate.eventCode, itemId: editingRate.itemId ?? "", venueId: String(editingRate.venueId), per: editingRate.per, amount: (editingRate.amountCents / 100).toFixed(2) }
                    : { eventCode: rateVenue === "RESTAURANT" ? "GALA_DINNER" : "", itemId: "", per: "PERSON" }
                }
                fields={[
                  { kind: "select", name: "eventCode", label: "Event", required: true, blankLabel: "Choose…", options: SPECIAL_EVENTS.filter((e) => (e.venues as readonly string[]).includes(rateVenue)).map((e) => ({ value: e.code, label: e.name })) },
                  { kind: "select", name: "itemId", label: "Price of", blankLabel: "The package itself", hint: "Or one add-on of that event.", options: addOns.map((a) => ({ value: String(a.id), label: `${a.name} (${eventNames(a.events)})` })) },
                  { kind: "select", name: "venueId", label: rateVenue === "HOTEL" ? "Hotel" : "Restaurant", required: true, blankLabel: "Choose…", options: venues.map((v) => ({ value: String(v.id), label: v.name })) },
                  {
                    kind: "select",
                    name: "per",
                    label: "Charged",
                    required: true,
                    options: [
                      { value: "PERSON", label: "Per person" },
                      { value: "EVENT", label: "Once for the event" },
                    ],
                  },
                  { kind: "text", name: "amount", label: "Price (US dollars)", required: true, inputMode: "decimal" },
                ]}
              />
            )}
            {editingRate ? (
              <div className="mt-4 border-t border-line pt-4">
                <ActionForm action={deleteSpecialRateAction} className="flex items-center gap-3">
                  <input type="hidden" name="id" value={editingRate.id} />
                  <SubmitButton variant="ghost" pendingLabel="Deleting…">
                    Delete this rate
                  </SubmitButton>
                  <span className="text-xs text-muted">Quotations that used it show &quot;no rate&quot; until another is added. Recorded in the audit log.</span>
                </ActionForm>
              </div>
            ) : null}
          </div>
        ) : canWrite ? (
          <div className="mb-4">
            <LinkButton href={`${BASE}?newRate=1#rates`}>New rate</LinkButton>
          </div>
        ) : null}

        <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
          <label className={label}>
            Event
            <select name="event" defaultValue={event ?? ""} className={`${select} normal-case tracking-normal`}>
              <option value="">All</option>
              {SPECIAL_EVENTS.map((e) => (
                <option key={e.code} value={e.code}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Hotel or restaurant
            <input name="q" defaultValue={q} className={`${select} w-56 normal-case tracking-normal`} />
          </label>
          <Button type="submit" variant="secondary">
            Filter
          </Button>
          <Link href={BASE} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
            Clear
          </Link>
        </form>

        {rates.items.length === 0 ? (
          <EmptyState title="No rates yet">No hotel or restaurant has a price for a conference or gala dinner yet. Until it does, a quotation that asks for one shows &quot;no rate&quot; and cannot be completed.</EmptyState>
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Event</th>
                <th className={TH}>Place</th>
                <th className={TH}>Price of</th>
                <th className={TH}>Charged</th>
                <th className={`${TH} text-right`}>US dollars</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {rates.items.map((r) => (
                <tr key={r.id} className="hover:bg-page">
                  <td className={TD}>{SPECIAL_EVENT_NAME[r.eventCode]}</td>
                  <td className={TD}>
                    <strong>{r.venueName}</strong> <span className="text-muted">{r.venue === "HOTEL" ? "Hotel" : "Restaurant"}</span> {r.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                  </td>
                  <td className={TD}>{r.itemName ?? "The package"}</td>
                  <td className={TD}>{r.per === "PERSON" ? "Per person" : "Once for the event"}</td>
                  <td className={`${TD} text-right tabular-nums`}>{formatUsd(r.amountCents)}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?rate=${r.id}#rates`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        <Pagination basePath={BASE} params={{ event, q }} page={rates.page} pageSize={rates.pageSize} total={rates.total} />
      </Card>
    </>
  );
}
