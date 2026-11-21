import { ActionForm } from "@/components/action-form";
import { Card } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import type { ClientLinkView } from "@/modules/booking/server";
import { createLinkAction, revokeLinkAction } from "../booking-actions";

/** FR-14.1: a link the client opens without logging in, to see the day-by-day itinerary (never the prices). */
export function ClientLinkCard({ quotationId, links, appUrl, canCreate }: { quotationId: number; links: ClientLinkView[]; appUrl: string; canCreate: boolean }) {
  return (
    <Card title="Share the itinerary with the client" description="A link that opens the day-by-day itinerary without a login. Prices are never shown. Anyone with the link can read it, so switch it off if it reaches the wrong person.">
      <div className="flex flex-col gap-4">
        {links.length === 0 ? <p className="text-sm text-muted">No link yet.</p> : null}
        {links.map((l) => (
          <div key={l.id} className="flex flex-col gap-2 rounded-md border border-line p-3">
            <label className="text-xs font-bold uppercase tracking-wider text-muted" htmlFor={`link-${l.id}`}>
              Client link
            </label>
            <input id={`link-${l.id}`} readOnly value={`${appUrl}/c/${l.token}`} className="h-11 w-full rounded-md border border-line-input bg-page px-3 text-sm" />
            <p className="text-xs text-muted">
              Made {l.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · opened {l.views} time{l.views === 1 ? "" : "s"}
              {l.lastViewedAt ? `, last on ${l.lastViewedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}
            </p>
            {canCreate ? (
              <ActionForm action={revokeLinkAction} className="flex">
                <input type="hidden" name="quotationId" value={quotationId} />
                <input type="hidden" name="linkId" value={l.id} />
                <SubmitButton variant="secondary">Switch this link off</SubmitButton>
              </ActionForm>
            ) : null}
          </div>
        ))}
        {canCreate ? (
          <ActionForm action={createLinkAction} className="flex">
            <input type="hidden" name="quotationId" value={quotationId} />
            <SubmitButton variant="secondary">{links.length ? "Make another link" : "Make a link for the client"}</SubmitButton>
          </ActionForm>
        ) : null}
      </div>
    </Card>
  );
}
