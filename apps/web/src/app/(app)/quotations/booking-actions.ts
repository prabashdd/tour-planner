"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission, requireUser } from "@/modules/identity/server";
import { updateFlightDetails } from "@/modules/quotation/server";
import {
  acceptClash,
  advanceReservation,
  assignResources,
  saveTechnicalVisits,
  cancelReservation,
  confirmReservation,
  convertToReservation,
  createClientLink,
  createCreditNote,
  createWrittenDraft,
  discardWrittenDraft,
  issueWrittenItinerary,
  saveWrittenDraft,
  reissueDocuments,
  reissueInvoice,
  revokeClientLink,
  saveGuestDetails,
  saveHotelConfirmation,
  setSettled,
} from "@/modules/booking/server";
import { text, toFormState, type FormState } from "@/lib/form-state";
import { guestsFrom } from "./guests-from-form";
import { notifySoon } from "@/lib/notify";

const quotationId = (fd: FormData): number => {
  const n = Number(text(fd, "quotationId"));
  if (!Number.isInteger(n) || n < 1) throw new Error("Missing quotation");
  return n;
};

const OK = (message: string): FormState => ({ ok: true, message });

/** The field-level problems in the same sentence, since these forms show one message above the fields. */
function failed(error: unknown, fd: FormData): FormState {
  const state = toFormState(error, fd);
  const details = state.fieldErrors ? Object.values(state.fieldErrors).join(". ") : "";
  return details && !state.message?.includes(details) ? { ...state, message: `${state.message ?? ""} ${details}.`.trim() } : state;
}

function done(id: number, message: string): FormState {
  revalidatePath(`/quotations/${id}`, "layout");
  revalidatePath("/quotations");
  revalidatePath("/");
  notifySoon(); // ADR 0041: the roles that have to act next are told (the bell and an email); a no-op when nothing was published
  return OK(message);
}

export async function convertAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_OPERATIONS); // ADR 0027: the Manager converts
  const id = quotationId(formData);
  try {
    await convertToReservation(actor, id, guestsFrom(formData));
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "Converted to a reservation. Transport allocates the vehicle and driver and Reservation books the hotels; then confirm it.");
}

export async function saveGuestsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    await saveGuestDetails(actor, id, guestsFrom(formData));
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "Guest details saved.");
}

const optionalId = (fd: FormData, name: string): number | null => {
  const raw = text(fd, name);
  return raw === "" ? null : Number(raw);
};

export async function hotelConfirmationAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    await saveHotelConfirmation(actor, id, Number(text(formData, "position")), { hotelContact: text(formData, "hotelContact"), reference: text(formData, "reference"), confirmedOn: text(formData, "confirmedOn"), agreedRate: text(formData, "agreedRate"), rateApprovedBy: text(formData, "rateApprovedBy"), remarks: text(formData, "remarks") });
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "The hotel's confirmation is recorded. Issue the documents again to put it on the voucher.");
}

export async function flightDetailsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    await updateFlightDetails(actor, id, { arrivalFlight: text(formData, "arrivalFlight"), arrivalTime: text(formData, "arrivalTime"), departureFlight: text(formData, "departureFlight"), departureTime: text(formData, "departureTime") });
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "The flights are saved. Issue the documents again to put them on the Itinerary and the vouchers.");
}

export async function assignAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    await assignResources(actor, id, { vehicleId: optionalId(formData, "vehicleId"), driverId: optionalId(formData, "driverId") });
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "Vehicle and driver saved.");
}

/** ADR 0063: Transport (or the Manager) records the technical visits, day by day. The boxes ticked are the visits made; saving replaces the list. */
export async function saveTechnicalVisitsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    const picks = formData
      .getAll("visit")
      .filter((v): v is string => typeof v === "string")
      .map((v) => ({ date: v.split("|")[0] ?? "", placeId: Number(v.split("|")[1]) }));
    await saveTechnicalVisits(actor, id, picks);
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "Technical visits saved.");
}

export async function acceptClashAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    await acceptClash(actor, id, text(formData, "key"), text(formData, "reason"));
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "Clash accepted, with your reason on record.");
}

export async function confirmReservationAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_OPERATIONS);
  const id = quotationId(formData);
  let invoice = "";
  try {
    invoice = (await confirmReservation(actor, id)).invoiceNumber;
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, `Confirmed. Invoice ${invoice} was issued.`);
}

export async function advanceAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_OPERATIONS);
  const id = quotationId(formData);
  const to = text(formData, "to") === "COMPLETED" ? "COMPLETED" : "IN_PROGRESS";
  try {
    await advanceReservation(actor, id, to);
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, to === "COMPLETED" ? "Marked as completed." : "Marked as in progress.");
}

export async function cancelReservationAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_OPERATIONS);
  const id = quotationId(formData);
  try {
    await cancelReservation(actor, id, text(formData, "reason"));
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "The reservation is cancelled.");
}

export async function settleAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  const settled = text(formData, "settled") === "yes";
  try {
    await setSettled(actor, id, settled);
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, settled ? "Marked as settled." : "Marked as not settled.");
}

export async function reissueAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  let version = 0;
  try {
    version = (await reissueInvoice(actor, id, text(formData, "note"))).version;
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, `Invoice version ${version} issued. The earlier versions are kept.`);
}

export async function creditNoteAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  let number = "";
  try {
    number = (await createCreditNote(actor, id, { amount: text(formData, "amount"), reason: text(formData, "reason") })).number;
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, `Credit note ${number} issued.`);
}

export async function createLinkAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_MANAGE);
  const id = quotationId(formData);
  try {
    await createClientLink(actor, id);
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "A link was made. Copy it and send it to the client.");
}

export async function revokeLinkAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_MANAGE);
  const id = quotationId(formData);
  try {
    await revokeClientLink(actor, id, Number(text(formData, "linkId")));
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "The link is switched off: it no longer opens.");
}

export async function reissueDocumentsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    await reissueDocuments(actor, id, text(formData, "note"), text(formData, "which") === "itinerary" ? "itinerary" : "all");
  } catch (error) {
    return failed(error, formData);
  }
  return done(id, "New versions of the documents were issued. The earlier versions are kept.");
}

// ---------------------------------------------------------------------------------------------------------------------
// The written itinerary (ADR 0017): a Manager or Head Office drafts it with ChatGPT or by hand, edits it, and issues it.
// ---------------------------------------------------------------------------------------------------------------------

/** Start a draft: `how` is "ai" (OpenAI through the API), "paste" (ChatGPT's reply pasted in) or "plain" (write it by hand). */
export async function startWrittenDraftAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_OPERATIONS);
  const id = quotationId(formData);
  const how = text(formData, "how");
  try {
    if (how === "ai") await createWrittenDraft(actor, id, { kind: "AI" });
    else if (how === "paste") await createWrittenDraft(actor, id, { kind: "PASTE", reply: text(formData, "reply") });
    else await createWrittenDraft(actor, id, { kind: "PLAIN" });
  } catch (error) {
    return failed(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("The draft is ready below. Read it, change what you like, then save it to make the PDF.");
}

/** ADR 0075: save the edits and make the Itinerary PDF with them: one step, so what is saved is what the PDF and the client link carry. */
export async function saveWrittenDraftAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_OPERATIONS);
  const id = quotationId(formData);
  const count = Math.min(Math.max(Number(text(formData, "dayCount")) || 0, 0), 400);
  const days = Array.from({ length: count }, (_, i) => ({ dayNumber: Number(text(formData, `d${i}number`)), heading: text(formData, `d${i}heading`), summary: text(formData, `d${i}summary`) }));
  try {
    await saveWrittenDraft(actor, id, { intro: text(formData, "intro"), closing: text(formData, "closing"), days });
    await issueWrittenItinerary(actor, id);
  } catch (error) {
    return failed(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Saved. A new version of the Itinerary PDF was made with it; open it from the link above. The client link shows it too.");
}

export async function discardWrittenDraftAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.BOOKING_OPERATIONS);
  const id = quotationId(formData);
  try {
    await discardWrittenDraft(actor, id);
  } catch (error) {
    return failed(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("The draft was discarded.");
}
