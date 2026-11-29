import { text } from "@/lib/form-state";
import type { GuestDetails } from "@/modules/quotation";

/** The guest details a form sends (the fields of GuestFields): the lead guest, the requests, and one row for each traveller. Shared by the Agent's confirmation (ADR 0059) and the Manager's conversion. */
export function guestsFrom(fd: FormData): GuestDetails {
  const count = Math.min(Math.max(Number(text(fd, "guestCount")) || 0, 0), 200);
  const guests: GuestDetails["guests"] = [];
  for (let i = 0; i < count; i++) {
    const kind = text(fd, `g${i}kind`);
    guests.push({ name: text(fd, `g${i}name`), nationality: text(fd, `g${i}nat`), kind: kind === "KID" || kind === "INFANT" ? kind : "ADULT" });
  }
  return { leadName: text(fd, "leadName"), leadEmail: text(fd, "leadEmail"), leadPhone: text(fd, "leadPhone"), requests: text(fd, "requests"), guests };
}
