import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { Alert, Card, PageHeader } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { getWrittenState, listDocuments } from "@/modules/booking/server";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { discardWrittenDraftAction, saveWrittenDraftAction, startWrittenDraftAction } from "../../booking-actions";
import { weekdayDate } from "../../_components/quote-view";

export const metadata: Metadata = { title: "Written itinerary" };

const box = "w-full rounded-md border border-line-input bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
const label = "flex flex-col gap-1.5 text-sm font-semibold text-ink-2";
const when = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/**
 * The written itinerary of a confirmed booking (ADR 0017): ChatGPT (or a person) writes the intro, a heading and a story for each day, and the closing. The
 * timed lines stay the system's own. A Manager or Head Office reads and edits the text, then saves it: saving makes the next version of the Itinerary PDF (ADR 0075).
 */
export default async function WrittenItineraryPage({ params }: PageProps<"/quotations/[id]/itinerary">) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) notFound();
  const actor = await requirePagePermission(PERMISSIONS.BOOKING_OPERATIONS);
  const state = await getWrittenState(actor, id).catch(() => null);
  if (!state) notFound();
  const itinerary = (await listDocuments(actor, id)).find((d) => d.kind === "ITINERARY")?.latest;

  return (
    <>
      <PageHeader title="Written itinerary" description={`${state.reference}. ChatGPT writes the intro, a heading and a short story for each day; the times and places below each day stay exactly as planned. Saving puts the text in the Itinerary PDF and on the client link.`} actions={<LinkButton variant="secondary" href={`/quotations/${id}`}>Back to the quotation</LinkButton>} />

      {state.issued ? (
        <div className="mb-5">
          <Alert tone="success">
            The written itinerary was saved{state.issuedAt ? ` on ${when(state.issuedAt)}` : ""}. It is in the Itinerary PDF{itinerary ? ` (version ${itinerary.version})` : ""} and on the client link.{" "}
            {itinerary ? (
              <a href={`/quotations/${id}/documents/${itinerary.id}`} target="_blank" rel="noreferrer" className="font-semibold underline">
                Open the Itinerary PDF
              </a>
            ) : null}
            {state.draft && !state.draftIsSaved ? " The text below has changes that are not saved yet, so they are not in the PDF." : ""}
          </Alert>
        </div>
      ) : null}

      {!state.draft ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Write it with ChatGPT" description="Only the plan, the times, the places and the hotels are sent: no guest names, contacts or prices.">
            {state.aiAvailable ? (
              <ActionForm action={startWrittenDraftAction}>
                <input type="hidden" name="quotationId" value={id} />
                <input type="hidden" name="how" value="ai" />
                <div>
                  <SubmitButton pendingLabel="Writing… this takes up to a minute">Write the itinerary with ChatGPT</SubmitButton>
                </div>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">The OpenAI key is not set up. An administrator adds it in Settings &gt; AI drafting. You can still use ChatGPT yourself with the prompt on the right.</p>
            )}
          </Card>

          <Card title="Or use your own ChatGPT" description="Copy the prompt, paste it into ChatGPT, then paste the whole reply here.">
            <div className="mb-3">
              <CopyButton text={state.prompt} label="Copy prompt for ChatGPT" />
            </div>
            <ActionForm action={startWrittenDraftAction}>
              <input type="hidden" name="quotationId" value={id} />
              <input type="hidden" name="how" value="paste" />
              <label className={label}>
                ChatGPT&apos;s reply
                <textarea name="reply" rows={6} placeholder="Paste the whole reply here" className={`${box} font-normal`} />
              </label>
              <div>
                <SubmitButton variant="secondary">Use this reply</SubmitButton>
              </div>
            </ActionForm>
          </Card>

          <Card title="Or write it by hand" description="Starts a draft with the plan's day titles and empty stories.">
            <ActionForm action={startWrittenDraftAction}>
              <input type="hidden" name="quotationId" value={id} />
              <input type="hidden" name="how" value="plain" />
              <div>
                <SubmitButton variant="secondary">Start a blank draft</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <Card
            title="Draft"
            description={`${state.draftSource === "AI" ? "Written by ChatGPT" : state.draftSource === "PASTED" ? "From a ChatGPT reply" : "Started by hand"}${state.draftAt ? `, ${when(state.draftAt)}` : ""}. Read every line and change what you like: saving puts it in the Itinerary PDF and on the client link.`}
          >
            <ActionForm action={saveWrittenDraftAction} className="flex flex-col gap-5">
              <input type="hidden" name="quotationId" value={id} />
              <input type="hidden" name="dayCount" value={state.days.length} />
              <label className={label}>
                Intro
                <textarea name="intro" rows={4} maxLength={1200} defaultValue={state.draft.intro} className={`${box} font-normal`} />
              </label>
              {state.days.map((d, i) => {
                const story = state.draft!.days.find((x) => x.dayNumber === d.dayNumber);
                return (
                  <fieldset key={d.dayNumber} className="rounded-lg border border-line p-4">
                    <legend className="px-1 text-xs font-bold uppercase tracking-wider text-muted">
                      Day {d.dayNumber} · {weekdayDate(d.date)} · {d.location}
                    </legend>
                    <input type="hidden" name={`d${i}number`} value={d.dayNumber} />
                    <div className="flex flex-col gap-3">
                      <label className={label}>
                        Heading
                        <input name={`d${i}heading`} defaultValue={story?.heading ?? ""} maxLength={120} className="h-10 w-full rounded-md border border-line-input bg-surface px-3 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25" />
                      </label>
                      <label className={label}>
                        Story
                        <textarea name={`d${i}summary`} rows={7} maxLength={1500} defaultValue={story?.summary ?? ""} className={`${box} font-normal`} />
                      </label>
                      <ul className="flex flex-col gap-1 border-l-2 border-line pl-3 text-xs text-muted" aria-label="The planned lines of this day, printed as they are">
                        {d.timeline.map((t, j) => (
                          <li key={j}>
                            {t.time ? <span className="mr-2 font-semibold tabular-nums">{t.time}</span> : null}
                            {t.details?.length ? (t.title ?? t.text) : t.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </fieldset>
                );
              })}
              <label className={label}>
                Closing
                <textarea name="closing" rows={3} maxLength={700} defaultValue={state.draft.closing} className={`${box} font-normal`} />
              </label>
              <div className="flex flex-wrap gap-3">
                <button type="submit" className={buttonClass("primary", "")}>
                  Save and make the PDF
                </button>
              </div>
              <p className="text-xs text-muted">Saving makes a new version of the Itinerary PDF and shows the text on the client link. The earlier versions stay on file.</p>
            </ActionForm>
            <ActionForm action={discardWrittenDraftAction} className="mt-4 border-t border-line pt-4">
              <input type="hidden" name="quotationId" value={id} />
              <div>
                <SubmitButton variant="secondary">{state.issued ? "Discard the draft (the saved itinerary stays)" : "Discard this draft"}</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        </div>
      )}
    </>
  );
}
