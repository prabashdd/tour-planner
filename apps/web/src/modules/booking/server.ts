/** booking - server-only public API. */
export {
  acceptClash,
  advanceReservation,
  assignResources,
  saveTechnicalVisits,
  bookingResources,
  cancelReservation,
  confirmReservation,
  convertToReservation,
  createCreditNote,
  getBooking,
  getCreditNotePdf,
  getInvoicePdf,
  getTechnicalVisitsPdf,
  reissueInvoice,
  runDailyProgress,
  saveGuestDetails,
  saveHotelConfirmation,
  setSettled,
} from "./service";
export type { BookingState, BookingView, DriverOption, GuestDetails, HotelStay, VehicleOption } from "./service";
export { ALERT_DAYS, BOOKING_NEED_LABEL, BOOKING_NEEDS, bookingsNeeding, buildTimeline, LOOKAHEAD_DAYS, managerDashboard, TIMELINE_DAYS, workDashboard } from "./dashboard";
export type { BookingNeed, DepartureRow, ManagerDashboard, NeedsRow, Timeline, TimelineBar, TimelineLane, WorkDashboard, WorkTile } from "./dashboard";
export { clientPicture, createClientLink, listClientLinks, revokeClientLink, viewSharedItinerary } from "./client-link";
export type { ClientLinkView, SharedView } from "./client-link";
export { getDocumentPdf, getItineraryWord, listDocuments, reissueDocuments } from "./documents";
export type { DocumentGroup, DocumentItem } from "./documents";
export { documentSpecs } from "./doc-context";
export type { DocumentKind } from "./doc-context";
export { formatInvoiceNumber } from "./invoicing";
export { bookingSchema, clashOverride, clientLink, creditNote, document, hotelConfirmation, invoice, invoiceCounter, reservation, reservationGuest, reservationRoom } from "./schema";
export { createWrittenDraft, discardWrittenDraft, getItineraryPrompt, getWrittenState, issueWrittenItinerary, saveWrittenDraft } from "./written";
export type { WrittenState } from "./written";
export { issuedWrittenForQuotation } from "./written-store";
export type { WrittenItinerary } from "./itinerary-prompt";
