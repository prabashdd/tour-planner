"use client";

import { useActionState } from "react";
import { EMPTY_FORM } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import type { FlightDetails } from "@/modules/quotation";
import { agentConfirmAction } from "../actions";
import { FlightFields } from "./flight-fields";
import { GuestFields, type ExistingGuest, type Party } from "./guest-fields";

/**
 * The Agent's confirmation that the client accepted (ADR 0027): the guest details (ADR 0059) and the flights (ADR 0035) are given here, then the
 * quotation goes to the Manager to convert. A form this long must not lose what was typed when the server finds a problem, so the values and the
 * messages the server sent back are put into the fields again.
 */
export function AgentConfirmForm({
  quotationId,
  party,
  lead,
  existing,
  nationality,
  flights,
}: {
  quotationId: number;
  party: Party;
  lead: { name: string; email: string; phone: string; requests: string };
  existing?: ExistingGuest[];
  nationality: string;
  /** Null for an Accommodation Only trip, which has no flights to give. */
  flights: FlightDetails | null;
}) {
  const [state, action] = useActionState(agentConfirmAction, EMPTY_FORM);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <p className="text-sm text-muted">
        Your Manager approved this quotation (H/O confirmed): the itinerary and price are locked. Once the client accepts it, give the guest details and confirm it here. Your Manager then converts it to a reservation; the office allocates the vehicle and
        driver and books the hotels.
      </p>
      <input type="hidden" name="quotationId" value={quotationId} />
      <div className="flex flex-col gap-4">
        <p className="text-sm font-semibold">The guests</p>
        <p className="text-xs text-muted">The office needs them to make the reservation, the vouchers and the documents. Give the lead guest and how to reach them, and every traveller&apos;s name.</p>
        <GuestFields party={party} lead={lead} existing={existing} nationality={nationality} values={state.values} errors={state.fieldErrors} />
      </div>
      {flights ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">The client&apos;s flights</p>
          <p className="text-xs text-muted">The office needs them to meet the guests at the airport and to plan the first and last day. Times are local airport times.</p>
          <FlightFields flights={flights} values={state.values} errors={state.fieldErrors} />
        </div>
      ) : null}
      <div>
        <SubmitButton>Confirm and send: the client has accepted</SubmitButton>
      </div>
    </form>
  );
}
