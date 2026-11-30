import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, TableWrap, TD, TH } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { StatusBadge } from "@/components/status-badge";
import { SPECIAL_EVENTS, SPECIAL_EVENT_NAME } from "@/modules/masterdata";
import { getSpecialRate, listSpecialItems, listSpecialRatesOfHotel } from "@/modules/masterdata/server";
import { formatUsd } from "@/modules/shared";
import { deleteSpecialRateAction, saveSpecialRateAction } from "../../special-requests/actions";

/**
 * What one hotel charges for conferences and the gala dinner (ADR 0049, ADR 0061), on the hotel's own page beside its room rates. A hotel that is not marked
 * as offering them has no prices to add: the card says how to switch it on. The same prices are on Master data > Special requests, for all hotels at once.
 */
async function Body({ propertyId, offers, canWrite, editRateId, adding }: { propertyId: number; offers: boolean; canWrite: boolean; editRateId: number | null; adding: boolean }) {
  const title = "Special requests: conferences and gala dinner";
  if (!offers) {
    return (
      <Card title={title}>
        <p className="text-sm text-muted">
          This hotel is not marked as offering conferences or the gala dinner, so it cannot be chosen for them and has no prices here.
          {canWrite ? (
            <>
              {" "}
              Tick <strong>Offers conferences and gala dinners</strong> in{" "}
              <Link href={`/admin/master-data/hotels/${propertyId}/edit`} className="font-semibold text-link hover:text-link-hover">
                Edit hotel
              </Link>{" "}
              to add its prices.
            </>
          ) : null}
        </p>
      </Card>
    );
  }
  const [rates, items, editing] = await Promise.all([listSpecialRatesOfHotel(propertyId), listSpecialItems(), editRateId ? getSpecialRate(editRateId) : Promise.resolve(null)]);
  const mine = editing && editing.venue === "HOTEL" && editing.venueId === propertyId ? editing : null; // a rate of another hotel is never edited from this page
  const addOns = items.filter((i) => i.kind === "ADDON");
  const back = `/admin/master-data/hotels/${propertyId}`;
  const groups = SPECIAL_EVENTS.map((e) => ({ code: e.code, rows: rates.filter((r) => r.eventCode === e.code) })).filter((g) => g.rows.length > 0);
  return (
    <Card
      title={title}
     
      description="What this hotel charges, in US dollars, for a group of 11 or more. The package is charged per person (adults and kids, infants free) or once for the event; an add-on is charged on top."
    >
      {canWrite && (adding || mine) ? (
        <div className="mb-5 rounded-lg border border-line p-4">
          <ManagedForm
            action={saveSpecialRateAction}
            hidden={{ ...(mine ? { id: mine.id } : {}), venue: "HOTEL", venueId: propertyId, returnTo: back }}
            cancelHref={`${back}#special-requests`}
            values={mine ? { eventCode: mine.eventCode, itemId: mine.itemId ?? "", per: mine.per, amount: (mine.amountCents / 100).toFixed(2) } : { eventCode: "", itemId: "", per: "PERSON" }}
            fields={[
              { kind: "select", name: "eventCode", label: "Event", required: true, blankLabel: "Choose…", options: SPECIAL_EVENTS.map((e) => ({ value: e.code, label: e.name })) },
              { kind: "select", name: "itemId", label: "Price of", blankLabel: "The package itself", hint: "Or one add-on of that event.", options: addOns.map((a) => ({ value: String(a.id), label: a.name })) },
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
          {mine ? (
            <div className="mt-4 border-t border-line pt-4">
              <ActionForm action={deleteSpecialRateAction} className="flex items-center gap-3">
                <input type="hidden" name="id" value={mine.id} />
                <input type="hidden" name="returnTo" value={back} />
                <SubmitButton variant="ghost" pendingLabel="Deleting…">
                  Delete this price
                </SubmitButton>
                <span className="text-xs text-muted">Quotations that used it show &quot;no rate&quot; until another is added. Recorded in the audit log.</span>
              </ActionForm>
            </div>
          ) : null}
        </div>
      ) : canWrite ? (
        <div className="mb-4">
          <LinkButton href={`${back}?newSpecialRate=1#special-requests`}>Add a price</LinkButton>
        </div>
      ) : null}

      {rates.length === 0 ? (
        <EmptyState title="No prices yet">Until this hotel has a price for an event, a quotation that asks for it shows &quot;no rate&quot; and cannot be sent.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Price of</th>
              <th className={TH}>Charged</th>
              <th className={`${TH} text-right`}>US dollars</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.code}>
              {/* the event is named once, above its prices */}
              <tr className="bg-page">
                <th colSpan={canWrite ? 4 : 3} scope="colgroup" className="px-4 py-2 text-left text-sm font-bold">
                  {SPECIAL_EVENT_NAME[g.code]} {g.rows.some((r) => r.source === "DEMO") ? <StatusBadge status="review" label="Demo" /> : null}
                </th>
              </tr>
              {g.rows.map((r) => (
                <tr key={r.id} className="hover:bg-page">
                  <td className={TD}>{r.itemName ?? "The package"}</td>
                  <td className={TD}>{r.per === "PERSON" ? "Per person" : "Once for the event"}</td>
                  <td className={`${TD} text-right tabular-nums`}>{formatUsd(r.amountCents)}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${back}?specialRate=${r.id}#special-requests`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          ))}
        </TableWrap>
      )}
      <p className="mt-3 text-xs text-muted">
        All hotels and restaurants at once:{" "}
        <Link href="/admin/master-data/special-requests#rates" className="font-semibold text-link hover:text-link-hover">
          Master data, Special requests
        </Link>
        .
      </p>
      {rates.length === 0 && !canWrite ? <Alert tone="info">No prices have been added for this hotel.</Alert> : null}
    </Card>
  );
}

type Props = { propertyId: number; offers: boolean; canWrite: boolean; editRateId: number | null; adding: boolean };

export function SpecialRequestsCard(props: Props) {
  return (
    <div id="special-requests" className="scroll-mt-6">
      <Body {...props} />
    </div>
  );
}
