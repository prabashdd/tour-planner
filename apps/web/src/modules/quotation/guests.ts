/**
 * The guest details of a booking: the lead guest, how to reach them, a name for every traveller, and the special requests (FR-11.4).
 * The Agent gives them when they confirm that the client accepted (ADR 0059); the Manager checks them when converting the quotation to a reservation.
 * Pure: safe in server and client code.
 */
import { z } from "zod";
import { DomainError, zodFieldErrors } from "@/modules/shared";

const guestSchema = z.object({
  name: z.string().trim().min(1, "Enter the traveller's name").max(120),
  nationality: z.string().trim().max(60).default(""),
  kind: z.enum(["ADULT", "KID", "INFANT"]),
});

export const guestDetailsSchema = z
  .object({
    leadName: z.string().trim().min(1, "Enter the lead guest's name").max(120),
    leadEmail: z
      .string()
      .trim()
      .max(200)
      .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email address"),
    leadPhone: z.string().trim().max(40).default(""),
    requests: z.string().trim().max(1000).default(""),
    guests: z.array(guestSchema).max(200),
  })
  .refine((v) => v.leadEmail !== "" || v.leadPhone !== "", { path: ["leadEmail"], message: "Give an email address or a phone number for the lead guest" });

export type GuestDetails = z.input<typeof guestDetailsSchema>;
export type GuestDetailsChecked = z.output<typeof guestDetailsSchema>;

/** The travellers a quotation is for: one row each, adults first, then children, then infants. */
export function travellerKinds(party: { adults: number; kidAges: readonly number[]; infants: number }) {
  return { ADULT: party.adults, KID: party.kidAges.length, INFANT: party.infants };
}

/** The details checked against the party of the quotation: every field valid, and exactly one named traveller for each adult, child and infant. */
export function checkGuestDetails(input: GuestDetails, party: { adults: number; kidAges: readonly number[]; infants: number }): GuestDetailsChecked {
  const parsed = guestDetailsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("invalid", "Check the guest details.", zodFieldErrors(parsed.error));
  const want = travellerKinds(party);
  const have = { ADULT: 0, KID: 0, INFANT: 0 };
  for (const g of parsed.data.guests) have[g.kind]++;
  if (want.ADULT !== have.ADULT || want.KID !== have.KID || want.INFANT !== have.INFANT) {
    const part = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    throw new DomainError(
      "invalid",
      `The quotation is for ${part(want.ADULT, "adult", "adults")}, ${part(want.KID, "child", "children")} and ${part(want.INFANT, "infant", "infants")}: name each traveller.`,
      { guests: "Name every traveller on the quotation" },
    );
  }
  return parsed.data;
}
