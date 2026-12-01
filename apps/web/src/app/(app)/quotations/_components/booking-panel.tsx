import { ActionForm } from "@/components/action-form";
import { PlacePhotosButton } from "@/components/place-photos-button";
import { StatusBadge } from "@/components/status-badge";
import { Alert, Card } from "@/components/ui/layout";
import { TextAreaField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { colomboToday } from "@/lib/holidays";
import { formatUsd } from "@/modules/shared";
import { badgeFor, STATUS_LABEL } from "@/modules/quotation";
import type { BookingState } from "@/modules/booking/server";
import { KeyValue } from "../../admin/master-data/ui";
import { FlightFields } from "./flight-fields";
import { GuestFields, KIND_LABEL, type Party } from "./guest-fields";
import { TechnicalVisitsCard } from "./technical-visits-card";
import { VehicleDriverFields } from "./vehicle-driver-fields";
import {
  acceptClashAction,
  advanceAction,
  assignAction,
  cancelReservationAction,
  confirmReservationAction,
  convertAction,
  creditNoteAction,
  flightDetailsAction,
  hotelConfirmationAction,
  reissueAction,
  saveGuestsAction,
  settleAction,
} from "../booking-actions";
import { shortDate } from "./quote-view";

/** An example of a reason that fits the clash being accepted (a room, a vehicle's papers, a busy vehicle or driver). */
function reasonExample(c: { kind: "ROOM" | "VEHICLE" | "DRIVER"; message: string }): string {
  if (c.kind === "ROOM") return "For example: the hotel confirmed another room by phone";
  if (c.kind === "VEHICLE") {
    if (/expires/.test(c.message)) return "For example: the insurance or licence is being renewed before the trip";
    if (/already on booking/.test(c.message)) return "For example: the other booking ends before this trip starts";
    if (/seats/.test(c.message)) return "For example: the party travels light and fits";
    return "For example: the vehicle is back in service";
  }
  if (/already on booking/.test(c.message)) return "For example: the other booking uses a different driver";
  return "For example: the driver is working again";
}

/** Reservation actions on the quotation page: convert, guests, vehicle and driver, availability, confirm, invoice, trip status (FR-11, FR-12). */
export function BookingPanel({ state, nationalityName }: { state: BookingState; nationalityName: string }) {
  const { quotation: q, booking: b } = state;
  /** A confirmed trip cannot be marked as started before its first day (the server refuses it too). */
  const tooEarly = b !== null && b.status === "CONFIRMED" && colomboToday() < b.startDate;
  const party: Party = {
    adults: q.plan.adults,
    kidAges: q.plan.kidAges,
    infants: q.plan.infants,
  };
  const nationality = nationalityName;

  // ADR 0027: an Agent sees the status and the vehicle and driver, read-only. The reservation, the allocation and the documents are the Manager's.
  if (!state.office) {
    if (!b) return null;
    return (
      <Card title="Reservation" description={`${shortDate(b.startDate)} to ${shortDate(b.endDate)}. Your Manager makes the reservation, allocates the vehicle and driver and issues the documents.`}>
        <div className="mb-4">
          <StatusBadge status={badgeFor(b.status)} label={STATUS_LABEL[b.status]} />
        </div>
        {b.needsTransport ? (
          <KeyValue
            items={[
              ["Vehicle", b.vehicle?.label ?? "Not allocated yet"],
              ["Driver", b.driver?.name ?? "Not allocated yet"],
            ]}
          />
        ) : null}
        {b.vehicle ? (
          <div className="mt-3">
            <PlacePhotosButton kind="vehicle" id={b.vehicle.id} name={b.vehicle.label} />
          </div>
        ) : null}
        <p className="mt-3 text-xs text-muted">You can see these details but not change them.</p>
      </Card>
    );
  }

  const flightsCard =
    q.plan.tripType !== "ACCOMMODATION_ONLY" ? (
      <Card title="Flights" description={`${q.flightsEntered ? "Entered by the Agent when the client confirmed." : "Taken from the quotation."} Correct them here if a flight changes. The price and the day plan stay as approved; issue the documents again to print the new flights.`}>
        <ActionForm key={JSON.stringify(q.flights)} action={flightDetailsAction} className="flex flex-col gap-4">
          <input type="hidden" name="quotationId" value={q.id} />
          <FlightFields flights={q.flights} />
          <div>
            <SubmitButton variant="secondary">Save the flights</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    ) : null;

  if (!b) {
    if (!state.canConvert) return null;
    return (
      <>
      <Card
        title="Convert to a reservation"
        description={`The Agent has confirmed that the client accepted${q.guestDetails ? " and gave the guest details below: check them, correct anything that is wrong" : ". Give the guest details"}; the system then re-checks that the rooms, a vehicle and a driver are free for these dates. Transport then allocates the vehicle and driver and Reservation books the hotels; confirm the booking once both are done and nothing clashes.`}
      >
        <ActionForm action={convertAction} className="flex flex-col gap-5">
          <GuestFields
            id={q.id}
            party={party}
            lead={{ name: q.guestDetails?.leadName ?? q.clientName, email: q.guestDetails?.leadEmail ?? "", phone: q.guestDetails?.leadPhone ?? "", requests: q.guestDetails?.requests ?? "" }}
            existing={q.guestDetails?.guests}
            nationality={nationality}
          />
          <div>
            <SubmitButton pendingLabel="Converting…">
              Convert to a reservation
            </SubmitButton>
          </div>
        </ActionForm>
      </Card>
      {flightsCard}
      </>
    );
  }

  return (
    <>
      <Card
        title="Reservation"
        description={`${shortDate(b.startDate)} to ${shortDate(b.endDate)}. Converted ${b.convertedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${b.confirmedAt ? `, confirmed ${b.confirmedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}.`}
      >
        <div className="mb-4">
          <StatusBadge
            status={badgeFor(b.status)}
            label={STATUS_LABEL[b.status]}
          />
        </div>
        <KeyValue
          items={[
            ["Lead guest", b.lead.name],
            ["Email", b.lead.email || null],
            ["Phone", b.lead.phone || null],
            ["Special requests", b.lead.requests || null],
            [
              "Travellers",
              b.guests
                .map((g) => `${g.name} (${KIND_LABEL[g.kind].toLowerCase()})`)
                .join(", ") || null,
            ],
          ]}
        />
        {b.can.edit ? (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">
              Correct the guest details
            </summary>
            <ActionForm
              key={`${b.lead.name}|${b.lead.email}|${b.lead.phone}|${b.guests.map((g) => g.name).join(",")}`}
              action={saveGuestsAction}
              className="mt-4 flex flex-col gap-5"
            >
              <GuestFields
                id={q.id}
                party={party}
                lead={b.lead}
                existing={b.guests}
                nationality={nationality}
              />
              <div>
                <SubmitButton variant="secondary">
                  Save guest details
                </SubmitButton>
              </div>
            </ActionForm>
          </details>
        ) : null}
      </Card>

      {b.can.flights ? flightsCard : null}

      {b.hotels.length && (b.can.hotels || b.hotels.some((h) => h.confirmation)) ? (
        <Card
          title="Hotel confirmations"
          description="For each hotel: who at the hotel confirmed the rooms, the rate agreed and who approved it, and what to tell the hotel. Your name is recorded as the Manager the confirmation was given to. All of it is printed on that hotel's Reservation Voucher when the documents are issued."
        >
          <ul className="flex flex-col gap-4">
            {b.hotels.map((h) => (
              <li key={h.position} className="rounded-md border border-line p-3 text-sm">
                <p className="font-semibold">{h.property}</p>
                <p className="text-xs text-muted">
                  {h.destination} · {shortDate(h.checkIn)} to {shortDate(h.checkOut)}
                </p>
                {h.confirmation ? (
                  <p className="mt-2">
                    Confirmed by <strong>{h.confirmation.hotelContact}</strong>
                    {h.confirmation.reference ? `, no. ${h.confirmation.reference}` : ""} on {shortDate(h.confirmation.confirmedOn)}, given to {h.confirmation.managerName}.
                    {h.confirmation.agreedRate ? ` Rate: ${h.confirmation.agreedRate}${h.confirmation.rateApprovedBy ? `, approved by ${h.confirmation.rateApprovedBy}` : ""}.` : ""}
                  </p>
                ) : (
                  <p className="mt-2 text-muted">Not recorded yet.</p>
                )}
                {b.can.hotels ? (
                  <ActionForm
                    key={`${h.position}|${JSON.stringify(h.confirmation)}`}
                    action={hotelConfirmationAction}
                    className="mt-3 grid gap-3 sm:grid-cols-3"
                  >
                    <input type="hidden" name="quotationId" value={q.id} />
                    <input type="hidden" name="position" value={h.position} />
                    <TextField label="Confirmed by (at the hotel)" name="hotelContact" defaultValue={h.confirmation?.hotelContact ?? ""} required autoComplete="off" />
                    <TextField label="Their confirmation number" name="reference" defaultValue={h.confirmation?.reference ?? ""} autoComplete="off" />
                    <TextField label="Confirmed date" name="confirmedOn" type="date" defaultValue={h.confirmation?.confirmedOn ?? new Date().toISOString().slice(0, 10)} required />
                    <TextField label="Rate agreed" name="agreedRate" defaultValue={h.confirmation?.agreedRate ?? ""} placeholder="DBL HB 85 USD PRPN" autoComplete="off" />
                    <TextField label="Rate approved by" name="rateApprovedBy" defaultValue={h.confirmation?.rateApprovedBy ?? ""} autoComplete="off" />
                    <div className="sm:col-span-3">
                      <TextAreaField label="Remarks to the hotel" name="remarks" rows={2} defaultValue={h.confirmation?.remarks ?? ""} placeholder="Good rooms with a view, rooms next to each other, Indian meals..." />
                    </div>
                    <div className="sm:col-span-3">
                      <SubmitButton variant="secondary">{h.confirmation ? "Update" : "Record"}</SubmitButton>
                    </div>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {b.needsTransport ? (
        <Card
          title="Vehicle and driver"
          description={`${b.vehicleTypeName ? `The quotation is priced for a ${b.vehicleTypeName}. ` : ""}${b.seatsNeeded ? `The party needs ${b.seatsNeeded} seats. ` : ""}Only vehicles and drivers that are free on these dates are offered; a vehicle whose papers expire before the trip is marked, and its clash has to be accepted, with a reason, before the booking can be confirmed.`}
        >
          {b.can.assign ? (
            <ActionForm
              key={`${b.vehicle?.id ?? 0}-${b.driver?.id ?? 0}`}
              action={assignAction}
              className="flex flex-col gap-4"
            >
              <input type="hidden" name="quotationId" value={q.id} />
              <VehicleDriverFields vehicle={b.vehicle} driver={b.driver} freeVehicles={b.freeVehicles} freeDrivers={b.freeDrivers} />
              <div>
                <SubmitButton variant="secondary">
                  Save vehicle and driver
                </SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <KeyValue
              items={[
                ["Vehicle", b.vehicle?.label ?? null],
                ["Driver", b.driver?.name ?? null],
              ]}
            />
          )}
          {b.vehicle ? (
            <div className="mt-3">
              <PlacePhotosButton kind="vehicle" id={b.vehicle.id} name={b.vehicle.label} />
            </div>
          ) : null}
        </Card>
      ) : null}

      {b.needsTransport ? <TechnicalVisitsCard quotationId={q.id} visits={b.technicalVisits} canEdit={b.can.technicalVisits} /> : null}

      {b.can.override || b.clashes.length ? (
      <Card
        title="Availability"
        description="Checked against this system's own bookings each time the page opens and again when you confirm."
      >
        {b.clashes.length === 0 ? (
          <Alert tone="success">
            No clashes with other bookings for these dates.
          </Alert>
        ) : (
          <ul className="flex flex-col gap-3">
            {b.clashes.map((c) => (
              <li
                key={c.key}
                className="rounded-md border border-line p-3 text-sm"
              >
                <p
                  className={
                    c.override ? "font-medium" : "font-semibold text-brand-ink"
                  }
                >
                  {c.override ? "Accepted: " : "Clash: "}
                  {c.message}
                </p>
                {c.override ? (
                  <p className="mt-1 text-xs text-muted">
                    {c.overrideBy ?? "A Manager"}: {c.override.reason}
                  </p>
                ) : b.can.override ? (
                  <ActionForm
                    action={acceptClashAction}
                    className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
                  >
                    <input type="hidden" name="quotationId" value={q.id} />
                    <input type="hidden" name="key" value={c.key} />
                    <div className="flex-1">
                      <TextField
                        label="Accept it because"
                        name="reason"
                        required
                        placeholder={reasonExample(c)}
                      />
                    </div>
                    <SubmitButton variant="secondary">
                      Accept this clash
                    </SubmitButton>
                  </ActionForm>
                ) : (
                  <p className="mt-1 text-xs text-muted">
                    Choose a free vehicle or driver, or accept it with a
                    reason.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-muted">
          There is no feed from the hotels: rooms are compared only with other
          bookings made here. Confirm a hotel&apos;s real availability with the
          hotel before confirming the booking.
        </p>
      </Card>
      ) : null}

      {b.can.confirm ? (
        <Card
          title="Confirm the booking"
          description="Confirming sets the booking to Confirmed and issues the invoice. Nothing is sent to the client or the driver."
        >
          {b.blockers.length ? (
            <div className="mb-4 flex flex-col gap-2">
              <Alert tone="error">Before it can be confirmed:</Alert>
              <ul className="list-disc pl-6 text-sm">
                {b.blockers.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <ActionForm
            action={confirmReservationAction}
            className="flex flex-col gap-2"
          >
            <input type="hidden" name="quotationId" value={q.id} />
            <div>
              <SubmitButton
                className={
                  b.blockers.length ? "pointer-events-none opacity-50" : ""
                }
                pendingLabel="Confirming…"
              >
                Confirm the booking
              </SubmitButton>
            </div>
          </ActionForm>
        </Card>
      ) : null}

      {b.invoice ? (
        <Card
          title={`Invoice ${b.invoice.number}`}
          description="The itemised bill as a record of the amount owed. No payment is taken or processed here."
        >
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <StatusBadge
              status={b.invoice.settled ? "confirmed" : "review"}
              label={b.invoice.settled ? "Settled" : "Not settled"}
            />
            {b.can.settle ? (
              <ActionForm action={settleAction} className="flex">
                <input type="hidden" name="quotationId" value={q.id} />
                <input
                  type="hidden"
                  name="settled"
                  value={b.invoice.settled ? "no" : "yes"}
                />
                <SubmitButton variant="secondary">
                  {b.invoice.settled
                    ? "Mark as not settled"
                    : "Mark as settled"}
                </SubmitButton>
              </ActionForm>
            ) : null}
          </div>
          <ul className="flex flex-col gap-2 text-sm">
            {b.invoice.versions.map((v) => (
              <li
                key={v.version}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line px-3 py-2"
              >
                <span>
                  <span className="font-semibold">Version {v.version}</span> ·{" "}
                  {v.issuedAt.toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}{" "}
                  · {formatUsd(v.totalCents)}
                  {v.note ? (
                    <span className="block text-xs text-muted">{v.note}</span>
                  ) : null}
                </span>
                <a
                  href={`/quotations/${q.id}/invoice?v=${v.version}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-link hover:text-link-hover"
                >
                  Open the PDF
                </a>
              </li>
            ))}
          </ul>
          {b.can.settle ? (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">
                Issue a new version
              </summary>
              <ActionForm
                action={reissueAction}
                className="mt-3 flex flex-col gap-3"
              >
                <input type="hidden" name="quotationId" value={q.id} />
                <TextField label="What changed" name="note" required />
                <div>
                  <SubmitButton variant="secondary">
                    Issue version {b.invoice.versions.length + 1}
                  </SubmitButton>
                </div>
              </ActionForm>
            </details>
          ) : null}
          {b.invoice.creditNotes.length ? (
            <div className="mt-5">
              <p className="mb-2 text-sm font-semibold">Credit notes</p>
              <ul className="flex flex-col gap-2 text-sm">
                {b.invoice.creditNotes.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line px-3 py-2">
                    <span>
                      <span className="font-semibold">{c.number}</span> · {c.issuedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {formatUsd(c.amountCents)}
                      <span className="block text-xs text-muted">{c.reason}</span>
                    </span>
                    <a href={`/quotations/${q.id}/invoice?cn=${c.id}`} target="_blank" rel="noreferrer" className="font-semibold text-link hover:text-link-hover">
                      Open the PDF
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {b.can.creditNote ? (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">Issue a credit note</summary>
              <ActionForm action={creditNoteAction} className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
                <input type="hidden" name="quotationId" value={q.id} />
                <TextField label="Amount (USD)" name="amount" inputMode="decimal" placeholder="125.50" required autoComplete="off" />
                <TextField label="What it is for" name="reason" required autoComplete="off" />
                <SubmitButton variant="secondary">Issue credit note</SubmitButton>
              </ActionForm>
              <p className="mt-2 text-xs text-muted">A credit note takes an amount off the invoice. It cannot be changed afterwards; a mistake is put right with another credit note.</p>
            </details>
          ) : null}
        </Card>
      ) : null}

      {b.can.advance || b.can.cancel ? (
        <Card title="Trip status">
          <div className="flex flex-col gap-4">
            {b.can.advance ? (
              <ActionForm
                action={advanceAction}
                className="flex flex-col gap-2"
              >
                <input type="hidden" name="quotationId" value={q.id} />
                <input
                  type="hidden"
                  name="to"
                  value={b.status === "CONFIRMED" ? "IN_PROGRESS" : "COMPLETED"}
                />
                <p className="text-sm text-muted">
                  The daily job does this on its own on the trip dates; use it
                  to move a trip along by hand.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <SubmitButton variant="secondary" disabled={tooEarly}>
                    {b.status === "CONFIRMED"
                      ? "The trip has started"
                      : "The trip is completed"}
                  </SubmitButton>
                  {tooEarly ? (
                    <span className="text-sm text-muted">
                      The trip starts on {shortDate(b.startDate)}. It cannot be marked as started before then.
                    </span>
                  ) : null}
                </div>
              </ActionForm>
            ) : null}
            {b.can.cancel ? (
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">
                  Cancel this reservation
                </summary>
                <ActionForm
                  action={cancelReservationAction}
                  className="mt-3 flex flex-col gap-3"
                >
                  <input type="hidden" name="quotationId" value={q.id} />
                  <p className="text-sm text-muted">
                    Only the status changes. The rooms, vehicle and driver are
                    freed; refunds are not handled here.
                  </p>
                  <TextField label="Reason" name="reason" required />
                  <div>
                    <SubmitButton variant="secondary">
                      Cancel the reservation
                    </SubmitButton>
                  </div>
                </ActionForm>
              </details>
            ) : null}
          </div>
        </Card>
      ) : null}
    </>
  );
}
