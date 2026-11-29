import type { SessionUser } from "@/modules/identity";
import { agentConfirm, getQuotation } from "@/modules/quotation/server";

type Flights = Parameters<typeof agentConfirm>[2];

/** Guest details that fit the party of a quotation: a lead guest and one named traveller for each adult, child and infant. */
export async function guestsFor(actor: SessionUser, id: number) {
  const { plan } = await getQuotation(actor, id);
  const kinds = [...Array<"ADULT">(plan.adults).fill("ADULT"), ...Array<"KID">(plan.kidAges.length).fill("KID"), ...Array<"INFANT">(plan.infants).fill("INFANT")] as ("ADULT" | "KID" | "INFANT")[];
  return {
    leadName: "Lead Guest",
    leadEmail: "lead@example.test",
    leadPhone: "",
    requests: "",
    guests: kinds.map((kind, i) => ({ name: `Guest ${i + 1}`, nationality: "", kind })),
  };
}

/** The Agent's confirmation with guest details that fit the quotation (ADR 0059 asks for them at the confirmation). */
export async function agentConfirmWithGuests(actor: SessionUser, id: number, flights?: Flights) {
  return agentConfirm(actor, id, flights, await guestsFor(actor, id));
}
