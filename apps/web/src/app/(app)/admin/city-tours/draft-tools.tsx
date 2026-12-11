"use client";

import { useRef, useState } from "react";
import { copyablePrompt, parseDraft, type DraftRequest, type TourDraft } from "@/modules/citytour";
import { draftTourTextsAction } from "./actions";

const box = "w-full rounded-md border border-line-input bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
const button = "inline-flex h-10 items-center rounded-md border border-line-input bg-surface px-4 text-sm font-semibold hover:bg-brand-tint hover:text-brand-ink disabled:opacity-60";

/**
 * The wording helpers of the city tour form (ADR 0016): "Draft with AI" asks OpenAI for the opening, the closing and a sentence or two per stop;
 * "Copy prompt" and "Paste a reply" do the same by hand in ChatGPT. Either way the words only fill the form: nothing is saved until Head Office reads them and saves.
 */
export function DraftTools({ aiAvailable }: { aiAvailable: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [replace, setReplace] = useState(false);
  const [reply, setReply] = useState("");
  const [copied, setCopied] = useState(false);

  const form = () => root.current!.closest("form")!;
  const field = (name: string) => form().elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;

  // The stops are added and removed in the form, so the stop numbers are read from the fields as they are now (s0name, s1name...).
  const stopNumbers = () =>
    Array.from(form().elements)
      .map((el) => /^s(\d+)name$/.exec((el as HTMLInputElement).name)?.[1])
      .filter((n): n is string => n !== undefined)
      .map(Number);

  function request(): DraftRequest | null {
    const tourName = field("name")?.value.trim() ?? "";
    const main = field("destinationId") as HTMLSelectElement | null;
    const also = field("alsoDestinationIds") as HTMLSelectElement | null;
    const destinations = [...(main?.selectedOptions ?? []), ...(also?.selectedOptions ?? [])].map((o) => o.text).filter(Boolean);
    const stops = stopNumbers().map((i) => field(`s${i}name`)?.value.trim() ?? "").filter(Boolean);
    if (!tourName || !stops.length) {
      setMessage({ tone: "error", text: "Give the tour a name and at least one stop first." });
      return null;
    }
    return { tourName, destinations, stops };
  }

  function fill(draft: TourDraft) {
    let filled = 0;
    const put = (name: string, value: string) => {
      const el = field(name);
      if (!el || !value) return;
      if (el.value.trim() && !replace) return;
      el.value = value;
      filled++;
    };
    put("intro", draft.intro);
    put("closing", draft.closing);
    const byName = new Map(draft.stops.map((s) => [s.name.toLowerCase(), s.text]));
    for (const i of stopNumbers()) put(`s${i}text`, byName.get((field(`s${i}name`)?.value.trim() ?? "").toLowerCase()) ?? "");
    setMessage({ tone: "ok", text: filled ? `Filled ${filled} text${filled === 1 ? "" : "s"}. Read them, change what you like, then save the tour.` : "Nothing was filled: those boxes already have wording. Tick the box to replace it." });
  }

  async function draft() {
    const req = request();
    if (!req) return;
    setBusy(true);
    setMessage(null);
    try {
      const out = await draftTourTextsAction(req);
      if (out.ok) fill(out.draft);
      else setMessage({ tone: "error", text: out.message });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    const req = request();
    if (!req) return;
    try {
      await navigator.clipboard.writeText(copyablePrompt(req));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      setMessage({ tone: "ok", text: "Prompt copied. Paste it into ChatGPT, then paste its reply below." });
    } catch {
      setMessage({ tone: "error", text: "The browser would not copy. Allow clipboard access and try again." });
    }
  }

  function paste() {
    const req = request();
    if (!req) return;
    try {
      fill(parseDraft(reply, req.stops));
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "That reply could not be read." });
    }
  }

  return (
    <div ref={root} className="flex flex-col gap-3 rounded-lg border border-line bg-page p-4">
      <p className="text-sm font-bold text-ink">Wording for the itinerary</p>
      <p className="text-sm text-muted">What the guests read about the tour and each stop. Draft it, read it, change it, then save. Only the tour and stop names are sent to the AI.</p>
      <div className="flex flex-wrap items-center gap-3">
        {aiAvailable ? (
          <button type="button" onClick={draft} disabled={busy} className={button}>
            {busy ? "Drafting…" : "Draft with AI"}
          </button>
        ) : (
          <span className="text-sm text-muted">Draft with AI is off: an administrator adds the OpenAI key in Settings &gt; AI drafting.</span>
        )}
        <button type="button" onClick={copy} className={button}>
          {copied ? "Copied" : "Copy prompt for ChatGPT"}
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="h-4 w-4 accent-brand" /> Replace wording already written
        </label>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">Paste ChatGPT&apos;s reply</summary>
        <div className="mt-2 flex flex-col gap-2">
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={5} placeholder="Paste the whole reply here" className={box} aria-label="ChatGPT's reply" />
          <div>
            <button type="button" onClick={paste} className={button}>
              Fill the form from this reply
            </button>
          </div>
        </div>
      </details>
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={`text-sm font-semibold ${message.tone === "error" ? "text-brand-ink" : "text-ink-2"}`}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
