import { ActionForm } from "@/components/action-form";
import { Alert, Card } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatUsd } from "@/modules/shared";
import type { PromotionRef } from "@/modules/masterdata/server";
import { GUIDE_TYPE_LABEL } from "@/modules/quotation";
import type { QuotationView } from "@/modules/quotation/server";
import { FlightFields } from "./flight-fields";
import { TransportExtras } from "./transport-extras";
import {
  addGuideAccommodationAction,
  addMiscCostAction,
  approveAction,
  cancelAction,
  agentConfirmAction,
  finalizeAction,
  removeMiscCostAction,
  returnAction,
  savePricingAction,
  setArrivalChargesAction,
  setDefaultDistancesAction,
  setExtraKmAction,
  submitAction,
  withdrawAction,
} from "../actions";

const input = "h-11 w-full rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
const label = "flex flex-col gap-1.5 text-sm font-semibold text-ink-2";

/** The Agent's pricing controls: markup and promotion (FR-19.2), with the review rule shown (FR-10.1). */
export function PricingPanel({ quotation, promotions }: { quotation: QuotationView; promotions: PromotionRef[] }) {
  const { plan, priced } = quotation;
  const reviewed = quotation.reviewRequired || !quotation.can.finalize; // ADR 0027: whoever cannot finalize is always reviewed
  return (
    <Card title="Markup and promotion" description="Your markup is built into the prices the client sees. Your Manager reviews every quotation before it is final, and may change distances and costs.">
      <ActionForm action={savePricingAction} className="grid items-start gap-x-4 gap-y-2 md:grid-cols-[10rem_minmax(0,1fr)_auto]">
        <input type="hidden" name="quotationId" value={quotation.id} />
        <label className={label}>
          Markup (%)
          <input name="markupPercent" inputMode="decimal" defaultValue={String(plan.markupPercent ?? priced.markupPercent)} className={input} />
        </label>
        <label className={label}>
          Special offer
          <select name="promotionId" defaultValue={plan.promotionId ? String(plan.promotionId) : ""} className={input}>
            <option value="">None</option>
            {promotions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}: {p.type === "PERCENTAGE" ? `${p.value / 100}% off` : p.type === "FIXED_AMOUNT" ? `${formatUsd(p.value)} off` : p.description}
              </option>
            ))}
            {plan.promotionId && !promotions.some((p) => p.id === plan.promotionId) ? <option value={plan.promotionId}>Applied offer (no longer running)</option> : null}
          </select>
        </label>
        <div className="flex flex-col gap-1.5">
          <span aria-hidden="true" className="invisible hidden text-sm leading-5 md:block">&nbsp;</span>
          <SubmitButton>Apply</SubmitButton>
        </div>
        <p className="text-xs text-muted md:col-span-3">Only offers running today that fit this trip&apos;s group size, season and destinations are listed (FR-19).</p>
      </ActionForm>
      <p className={`mt-4 rounded-md border px-3 py-2 text-sm font-semibold ${reviewed ? "border-status-review-fg/30 bg-status-review-bg text-status-review-fg" : "border-status-confirmed-fg/30 bg-status-confirmed-bg text-status-confirmed-fg"}`}>
        {reviewed ? "Manager review required. " : "No Manager review needed. "}
        {quotation.reviewRequired ? quotation.reviewReason : reviewed ? "The Manager approves every quotation an Agent sends." : quotation.reviewReason}
      </p>
    </Card>
  );
}

/** Send, confirm, withdraw or cancel: what the Agent can do with this quotation now (FR-10.2, FR-10.4; ADR 0027). */
export function AgentActions({ quotation }: { quotation: QuotationView }) {
  const { can, status } = quotation;
  if (!can.submit && !can.finalize && !can.withdraw && !can.cancel && !can.edit && !can.agentConfirm) return null;
  return (
    <Card title="What next">
      <div className="flex flex-col gap-5">
        {can.agentConfirm ? (
          <ActionForm action={agentConfirmAction} className="flex flex-col gap-3">
            <p className="text-sm text-muted">
              Your Manager approved this quotation (H/O confirmed): the itinerary and price are locked. Once the client accepts it, confirm it here. Your Manager then converts it to a reservation; the office allocates the vehicle and driver and books the hotels.
            </p>
            <input type="hidden" name="quotationId" value={quotation.id} />
            {quotation.plan.tripType !== "ACCOMMODATION_ONLY" ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold">The client&apos;s flights</p>
                <p className="text-xs text-muted">The office needs them to meet the guests at the airport and to plan the first and last day. Times are local airport times.</p>
                <FlightFields flights={quotation.flights} />
              </div>
            ) : null}
            <div>
              <SubmitButton>Confirm: the client has accepted</SubmitButton>
            </div>
          </ActionForm>
        ) : null}
        {can.edit ? (
          <div className="flex flex-col gap-3">
            {quotation.reviewRequired || !can.finalize ? (
              <p className="text-sm text-muted">This quotation needs Tour Manager&apos;s approval. They may return it with comments, or change distances and costs; you change it and send it again until it is approved. Approval locks it (H/O confirmed), and then you confirm it once the client accepts.</p>
            ) : (
              <p className="text-sm text-muted">No review is needed. Finalize it once the client accepts: the itinerary and price are then locked. You can also send it to your Manager if you want a second look.</p>
            )}
            {!quotation.priced.complete ? <Alert tone="error">Fix the items listed at the bottom of this page first. You can leave now and carry on later from your dashboard: the Draft is saved.</Alert> : null}
            <div className="flex flex-wrap items-start gap-4">
              <ActionForm action={submitAction} className="flex flex-col gap-2">
                <input type="hidden" name="quotationId" value={quotation.id} />
                <SubmitButton variant={quotation.reviewRequired || !can.finalize ? "primary" : "secondary"} className={!can.submit ? "pointer-events-none opacity-50" : ""}>
                  Submit to Manager
                </SubmitButton>
              </ActionForm>
              {!quotation.reviewRequired && can.finalize ? (
                <ActionForm action={finalizeAction} className="flex flex-col gap-2">
                  <input type="hidden" name="quotationId" value={quotation.id} />
                  <SubmitButton className={!can.finalize ? "pointer-events-none opacity-50" : ""}>Finalize: the client has accepted</SubmitButton>
                </ActionForm>
              ) : null}
            </div>
          </div>
        ) : null}
        {can.withdraw ? (
          <ActionForm action={withdrawAction} className="flex flex-col gap-2">
            <p className="text-sm text-muted">Waiting for a Manager to review it. You can take it back to change it.</p>
            <input type="hidden" name="quotationId" value={quotation.id} />
            <div>
              <SubmitButton variant="secondary">Take it back to edit</SubmitButton>
            </div>
          </ActionForm>
        ) : null}
        {can.cancel && status !== "CANCELLED" ? (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-ink-2">Cancel this quotation</summary>
            <ActionForm action={cancelAction} className="mt-3 flex max-w-md flex-col gap-3">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <label className={label}>
                Reason (optional)
                <input name="reason" maxLength={500} className={input} />
              </label>
              <p className="text-xs text-muted">Cancelling only changes the status. Nothing is refunded or sent.</p>
              <div>
                <SubmitButton variant="secondary">Cancel the quotation</SubmitButton>
              </div>
            </ActionForm>
          </details>
        ) : null}
      </div>
    </Card>
  );
}

/** Extra distance only the Manager (or Head Office) can add: it joins the total mileage and is costed at the vehicle's per-km rate. */
export function ExtraKmForm({ quotation }: { quotation: QuotationView }) {
  const noTransport = quotation.plan.tripType === "ACCOMMODATION_ONLY";
  if (noTransport) return null;
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-bold">Extra distance (Manager only)</h3>
      <ActionForm action={setExtraKmAction} className="grid items-end gap-3 md:grid-cols-[9rem_minmax(0,1fr)_auto]">
        <input type="hidden" name="quotationId" value={quotation.id} />
        <label className={label}>
          Extra km
          <input name="km" inputMode="decimal" defaultValue={quotation.extraKm.km || ""} placeholder="0" className={input} />
        </label>
        <label className={label}>
          Note
          <input name="note" maxLength={300} defaultValue={quotation.extraKm.note ?? ""} placeholder="Why the extra distance is needed" className={input} />
        </label>
        <SubmitButton variant="secondary">Save</SubmitButton>
      </ActionForm>
      <p className="text-xs text-muted">
        {quotation.pricingBasis === "SHEET"
          ? `Added to the trip's total mileage (${quotation.priced.summary.totalKm} km now): every vehicle on the costing sheet is costed on it, so it is in the price, not a line of its own.`
          : `Added to the trip's total mileage (${quotation.priced.summary.totalKm} km now) and priced at the vehicle's per-kilometre rate as its own line.`}{" "}
        Leave it blank or 0 to remove it. The Agent sees it but cannot change it.
      </p>
    </div>
  );
}

export type DefaultDistanceRow = { id: number; position: "START" | "END"; fromName: string; toName: string; km: number; kept: boolean };

/** The default distances of this quotation (ADR 0051): tick the ones that stay, untick one to take it off. */
function DefaultDistancesForm({ quotation, distances }: { quotation: QuotationView; distances: DefaultDistanceRow[] }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-bold">Default distances</h3>
      <ActionForm action={setDefaultDistancesAction} className="flex flex-col gap-3">
        <input type="hidden" name="quotationId" value={quotation.id} />
        <ul className="flex flex-col gap-2">
          {distances.map((d) => (
            <li key={d.id}>
              <input type="hidden" name="allDistance" value={d.id} />
              <label className="flex cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" name="keepDistance" value={d.id} defaultChecked={d.kept} className="h-5 w-5 accent-brand" />
                <span>
                  <span className="font-semibold">
                    {d.fromName} to {d.toName}
                  </span>{" "}
                  <span className="text-muted">
                    {d.km} km, {d.position === "START" ? "first day" : "last day"}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div>
          <SubmitButton variant="secondary">Save distances</SubmitButton>
        </div>
      </ActionForm>
      <p className="text-xs text-muted">Every tour with transport has these drives, costed at the vehicle&apos;s per-kilometre rate. Untick one to take it off this quotation; the change is recorded. The Agent cannot change them.</p>
    </div>
  );
}

export type ArrivalChargeRow = { id: number; name: string; mandatory: boolean; defaultCents: number | null; managerCents: number | null };

/** The charges of the arrival day on this quotation, with Head Office's default and the Manager's own amount (ADR 0050). */
function ArrivalChargesForm({ quotation, charges }: { quotation: QuotationView; charges: ArrivalChargeRow[] }) {
  const money = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-bold">Arrival day charges</h3>
      <ActionForm action={setArrivalChargesAction} className="flex flex-col gap-3">
        <input type="hidden" name="quotationId" value={quotation.id} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {charges.map((c) => (
            <label key={c.id} className={label}>
              {c.name} ({c.mandatory ? "Mandatory" : "On request"}), USD
              <input name={`amount.${c.id}`} inputMode="decimal" defaultValue={money(c.managerCents)} placeholder={c.defaultCents === null ? "No default price" : `Default ${money(c.defaultCents)}`} className={input} />
            </label>
          ))}
        </div>
        <div>
          <SubmitButton variant="secondary">Save amounts</SubmitButton>
        </div>
      </ActionForm>
      <p className="text-xs text-muted">The Agent asks for the charges; the amounts are Head Office&apos;s defaults unless you type one here. Leave a box blank to use the default. Each is its own line, priced with the Agent&apos;s markup. Changes are recorded.</p>
    </div>
  );
}

/** The Manager's review: add costs (FR-18, FR-6.6), then approve or return with comments (FR-10.3). */
export function ReviewPanel({
  quotation,
  miscTypes,
  destinations,
  arrivalCharges,
  defaultDistances,
}: {
  quotation: QuotationView;
  arrivalCharges: ArrivalChargeRow[];
  defaultDistances: DefaultDistanceRow[];
  miscTypes: { id: number; name: string; byNationality: boolean }[];
  destinations: { id: number; name: string; nights: number }[];
}) {
  const manual = quotation.misc;
  const national = quotation.priced.summary.guideType === GUIDE_TYPE_LABEL.NATIONAL;
  return (
    <div className="flex flex-col gap-6">
      <TransportExtras quotation={quotation} />
      {quotation.can.addMisc ? (
        <Card title="Costs you add during review" description="Each is its own line on the quotation, separate from the Agent's own expenses. They are priced with the Agent's markup.">
          {manual.length ? (
            <ul className="mb-4 flex flex-col divide-y divide-divider rounded-lg border border-line">
              {manual.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
                  <span>
                    <strong>{m.label}</strong>
                    <span className="block text-xs text-muted">
                      {m.quantity} × {formatUsd(m.unitCents)} · {m.rateSource === "MANUAL" ? "amount entered by hand" : "configured rate"}
                      {m.note ? ` · ${m.note}` : ""}
                    </span>
                  </span>
                  <ActionForm action={removeMiscCostAction} className="inline">
                    <input type="hidden" name="quotationId" value={quotation.id} />
                    <input type="hidden" name="costId" value={m.id} />
                    <SubmitButton variant="ghost">Remove</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : null}
          <ActionForm action={addMiscCostAction} className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_9rem_minmax(0,1fr)_auto]">
            <input type="hidden" name="quotationId" value={quotation.id} />
            <label className={label}>
              Cost
              <select name="miscTypeId" className={input} defaultValue="">
                <option value="">Other cost (describe it)</option>
                {miscTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.byNationality ? " (by nationality)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Description (for an other cost)
              <input name="label" maxLength={120} placeholder="For example: Boat ride" className={input} />
            </label>
            <label className={label}>
              Quantity
              <input name="quantity" inputMode="decimal" defaultValue="1" className={input} />
            </label>
            <label className={label}>
              Amount (USD)
              <input name="amountUsd" inputMode="decimal" placeholder="Configured rate" className={input} />
            </label>
            <label className={label}>
              Note
              <input name="note" maxLength={300} className={input} />
            </label>
            <SubmitButton variant="secondary">Add</SubmitButton>
          </ActionForm>
          <p className="mt-2 text-xs text-muted">Leave the amount blank to use the configured rate (the guest&apos;s nationality rate for sightseeing fees); type an amount only where no rate is configured. For an other cost, describe it and type the amount.</p>
          <div className="mt-6 border-t border-divider pt-5">
            <ExtraKmForm quotation={quotation} />
          </div>
          {defaultDistances.length ? (
            <div className="mt-6 border-t border-divider pt-5">
              <DefaultDistancesForm quotation={quotation} distances={defaultDistances} />
            </div>
          ) : null}
          {arrivalCharges.length ? (
            <div className="mt-6 border-t border-divider pt-5">
              <ArrivalChargesForm quotation={quotation} charges={arrivalCharges} />
            </div>
          ) : null}

          {national ? (
            <div className="mt-6 border-t border-divider pt-5">
              <h3 className="text-sm font-bold">Extra National Guide accommodation</h3>
              <p className="mt-1 text-xs text-muted">The guide&apos;s room for each night is already in the price (Master data, Guides, Guide Costs). Add more here only for a night the scheme does not cover.</p>
              <ActionForm action={addGuideAccommodationAction} className="mt-3 grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_7rem_9rem_auto]">
                <input type="hidden" name="quotationId" value={quotation.id} />
                <label className={label}>
                  Destination
                  <select name="destinationId" className={input} defaultValue={destinations[0]?.id ?? ""}>
                    {destinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.nights} night{d.nights === 1 ? "" : "s"})
                      </option>
                    ))}
                  </select>
                </label>
                <label className={label}>
                  Nights
                  <input name="nights" inputMode="decimal" defaultValue={destinations[0]?.nights ?? 1} className={input} />
                </label>
                <label className={label}>
                  Per night (USD)
                  <input name="amountUsd" inputMode="decimal" placeholder="Configured rate" className={input} />
                </label>
                <SubmitButton variant="secondary">Add</SubmitButton>
              </ActionForm>
            </div>
          ) : null}
        </Card>
      ) : quotation.can.setExtraKm ? (
        <Card title="Extra distance" description="The costing sheet prices this quotation, so the sheet's own costs stand. Distance you add here is counted in its kilometres.">
          <ExtraKmForm quotation={quotation} />
        </Card>
      ) : null}

      {quotation.can.review ? (
        <Card title="Your decision" description="Approving finalizes the quotation and locks the itinerary and price. Returning sends it back to the Agent with your comments, and they can send it again.">
          <div className="grid gap-6 md:grid-cols-2">
            <ActionForm action={approveAction} className="flex flex-col gap-3">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <label className={label}>
                Comment (optional)
                <input name="comment" maxLength={2000} className={input} />
              </label>
              <div>
                <SubmitButton>Approve and finalize</SubmitButton>
              </div>
            </ActionForm>
            <ActionForm action={returnAction} className="flex flex-col gap-3">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <label className={label}>
                What should the Agent change?
                <textarea name="comment" required rows={3} maxLength={2000} className="w-full rounded-md border border-line-input bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25" />
              </label>
              <div>
                <SubmitButton variant="secondary">Return to the Agent</SubmitButton>
              </div>
            </ActionForm>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
