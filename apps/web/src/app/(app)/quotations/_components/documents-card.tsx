import { ActionForm } from "@/components/action-form";
import { Card } from "@/components/ui/layout";
import { SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { DocumentGroup } from "@/modules/booking/server";
import { reissueDocumentsAction } from "../booking-actions";

const KIND_HELP: Record<string, string> = {
  ITINERARY: "For the client: the day-by-day plan, where they stay, links to photos and maps.",
  RESERVATION_VOUCHER: "For one hotel: the stay, the rooms and the guests. No prices.",
  SERVICE_VOUCHER: "For one supplier of a service. No prices.",
};

const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** FR-12.1, FR-12.3: the Itinerary, the Reservation Voucher and the Service Vouchers of a confirmed booking, as PDFs, every version kept. Nothing is sent: download and forward. */
export function DocumentsCard({ quotationId, groups, canReissue, canWrite, canHotelVouchers = false, canWord = false }: { quotationId: number; groups: DocumentGroup[]; canReissue: boolean; /** A Manager or Head Office may write the itinerary with ChatGPT (ADR 0017). */ canWrite: boolean; /** Reservation and Head Office generate the hotel Reservation Vouchers (ADR 0040). */ canHotelVouchers?: boolean; /** A Manager or Head Office may download the Itinerary as a Word file to edit (ADR 0043). */ canWord?: boolean }) {
  const hotelVouchersMade = groups.some((g) => g.kind === "RESERVATION_VOUCHER");
  if (!groups.length) return null;
  const href = (id: number) => `/quotations/${quotationId}/documents/${id}`;
  return (
    <Card
      title={groups.every((g) => g.kind === "ITINERARY") ? "Itinerary" : "Itinerary and vouchers"}
      description={
        groups.every((g) => g.kind === "ITINERARY")
          ? "Made when your Manager confirmed the booking, with no prices. Download it and forward it to the client."
          : "The Itinerary and the service vouchers are made when the booking is confirmed; the hotel Reservation Vouchers are made by the Reservation team once the hotels are booked. None shows a price. The system does not send them: download each one and forward it to the client, the driver or the hotel."
      }
    >
      <ul className="flex flex-col gap-3">
        {groups.map((g) => (
          <li key={`${g.kind}-${g.subject}`} className="rounded-md border border-line p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <span className="font-semibold">{g.title}</span>
                <span className="block text-xs text-muted">{KIND_HELP[g.kind]}</span>
              </span>
              <a href={href(g.latest.id)} target="_blank" rel="noreferrer" className="font-semibold text-link hover:text-link-hover">
                Open the PDF{g.latest.version > 1 ? ` (version ${g.latest.version})` : ""}
              </a>
            </div>
            {g.latest.note ? <p className="mt-1 text-xs text-muted">Version {g.latest.version}, {date(g.latest.issuedAt)}: {g.latest.note}</p> : null}
            {canWrite && g.kind === "ITINERARY" ? (
              <p className="mt-2 text-xs text-muted">
                <a href={`/quotations/${quotationId}/itinerary`} className="font-semibold text-link hover:text-link-hover">
                  Write the itinerary with ChatGPT
                </a>{" "}
                An intro, a heading and a story for each day. You read and edit it, then save it, and it goes into a new version of this PDF.
              </p>
            ) : null}
            {canWord && g.kind === "ITINERARY" ? (
              <p className="mt-2 text-xs text-muted">
                <a href={`/quotations/${quotationId}/itinerary/word`} className="font-semibold text-link hover:text-link-hover">
                  Download for Word
                </a>{" "}
                to change it by hand before you share it. It is made fresh from the booking as it is now, with no prices, and is not saved here: the PDF above is the issued copy.
              </p>
            ) : null}
            {g.earlier.length ? (
              <p className="mt-1 text-xs text-muted">
                Earlier:{" "}
                {g.earlier.map((e, i) => (
                  <span key={e.id}>
                    {i ? ", " : ""}
                    <a href={href(e.id)} target="_blank" rel="noreferrer" className="font-semibold text-link hover:text-link-hover">
                      version {e.version}
                    </a>{" "}
                    ({date(e.issuedAt)})
                  </span>
                ))}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {canHotelVouchers && !hotelVouchersMade ? (
        <ActionForm action={reissueDocumentsAction} className="mt-4 flex flex-col gap-3 rounded-md border border-line p-3">
          <input type="hidden" name="quotationId" value={quotationId} />
          <p className="text-sm font-semibold">The hotel Reservation Vouchers are not made yet</p>
          <p className="text-sm text-muted">Record each hotel&apos;s confirmation first (the rate, who approved it, the remarks): it is printed on the voucher. This makes one voucher for each hotel.</p>
          <TextField label="Note" name="note" required defaultValue="Hotel reservations made" id="hotel-vouchers-note" />
          <div>
            <SubmitButton>Issue the hotel vouchers</SubmitButton>
          </div>
        </ActionForm>
      ) : null}
      {canReissue ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">Issue the documents again</summary>
          <ActionForm action={reissueDocumentsAction} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="quotationId" value={quotationId} />
            <p className="text-sm text-muted">Makes a new version from the booking as it is now (a hotel&apos;s phone, the driver or the vehicle). The earlier versions stay on file.</p>
            <SelectField label="Which documents" name="which" defaultValue="all" id="documents-which">
              <option value="all">Every document</option>
              <option value="itinerary">The Itinerary only</option>
            </SelectField>
            <TextField label="Why" name="note" required id="documents-note" />
            <div>
              <SubmitButton variant="secondary">Issue new versions</SubmitButton>
            </div>
          </ActionForm>
        </details>
      ) : null}
    </Card>
  );
}
