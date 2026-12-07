"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatConversation, ChatMessage, ChatPerson, ChatSnapshot } from "@/modules/messaging";
import { Icon } from "./icons";

type SendResult = { ok: true; message: ChatMessage } | { ok: false; error: string };

const MAX_LENGTH = 2000;
/** How often the bubble asks for news (ADR 0081): quick while a conversation is open and lively, slower as it goes quiet, rare when only the badge matters. */
const POLL_MS = { closed: 30_000, list: 10_000, chat: 3_000, chatQuiet: 10_000 };
const QUIET_AFTER_MS = 60_000;

const TZ = "Asia/Colombo";
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
function dayLabel(iso: string): string {
  const key = dayKey(iso);
  if (key === dayKey(new Date().toISOString())) return "Today";
  if (key === dayKey(new Date(Date.now() - 86_400_000).toISOString())) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
}
function shortWhen(iso: string): string {
  return dayKey(iso) === dayKey(new Date().toISOString()) ? timeOf(iso) : new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short" });
}
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-bold text-brand-ink">
      {initials(name)}
    </span>
  );
}

/**
 * The staff chat bubble (ADR 0081): a round button at the bottom-right of every office page that opens a small chat panel. Person to person, text only.
 * The server decides who may see it; this component only polls /api/messaging and sends with the action it is given.
 */
export function ChatBubble({ send }: { send: (toId: string, text: string) => Promise<SendResult> }) {
  const [open, setOpen] = useState(false);
  const [withId, setWithId] = useState<string | null>(null);
  const [snap, setSnap] = useState<ChatSnapshot | null>(null);
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lastActivity = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Asks now and carries on polling at the pace of the current view (set by the polling loop). */
  const kick = useRef<() => void>(() => {});
  const view = useRef({ open, withId });
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    view.current = { open, withId };
  }, [open, withId]);

  const refresh = useCallback(async () => {
    const { open: isOpen, withId: current } = view.current;
    try {
      const query = new URLSearchParams({ people: isOpen ? "1" : "0" });
      if (isOpen && current) query.set("with", current);
      const response = await fetch(`/api/messaging?${query}`, { cache: "no-store" });
      if (!response.ok) return;
      const next = (await response.json()) as ChatSnapshot;
      // ignore an answer to a question about a conversation that is no longer the open one
      if (view.current.withId !== current || view.current.open !== isOpen) return;
      setSnap((prev) => {
        if (next.thread && prev?.thread?.messages.length !== next.thread.messages.length) lastActivity.current = Date.now();
        // a closed bubble asks without the colleague list: keep the one it already has
        return isOpen ? next : { ...next, people: prev?.people ?? [] };
      });
      if (next.thread) setPending((p) => p.filter((m) => !next.thread!.messages.some((x) => x.id === m.id)));
    } catch {
      // offline or the server restarted: the next poll tries again
    }
  }, []);

  // The polling loop. It stops while the tab is hidden and picks up again, at once, when the tab is shown.
  useEffect(() => {
    let stopped = false;
    lastActivity.current = Date.now();
    const delay = () => {
      const { open: isOpen, withId: current } = view.current;
      if (!isOpen) return POLL_MS.closed;
      if (!current) return POLL_MS.list;
      return Date.now() - lastActivity.current > QUIET_AFTER_MS ? POLL_MS.chatQuiet : POLL_MS.chat;
    };
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") await refresh();
      if (!stopped) timer.current = setTimeout(tick, delay());
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      kick.current();
    };
    kick.current = () => {
      if (timer.current) clearTimeout(timer.current);
      void tick();
    };
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  function go(next: { open?: boolean; withId?: string | null }) {
    const nextOpen = next.open ?? open;
    const nextWith = next.withId === undefined ? withId : next.withId;
    view.current = { open: nextOpen, withId: nextWith };
    setOpen(nextOpen);
    setWithId(nextWith);
    setError(null);
    setPending([]);
    lastActivity.current = Date.now();
    stickToBottom.current = true;
    // ask at once, then carry on at the pace of the new view
    kick.current();
  }

  const thread = snap?.thread && snap.thread.with.id === withId ? snap.thread : null;
  const messages = useMemo(() => (thread ? [...thread.messages, ...pending.filter((m) => !thread.messages.some((x) => x.id === m.id))] : []), [thread, pending]);

  useEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, withId]);

  async function submit() {
    const text = draft.trim();
    if (!withId || !text || sending) return;
    setSending(true);
    setError(null);
    try {
      const result = await send(withId, text);
      if (result.ok) {
        setPending((p) => [...p, result.message]);
        setDraft("");
        lastActivity.current = Date.now();
        stickToBottom.current = true;
      } else setError(result.error);
    } catch {
      setError("Could not send. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  const unread = snap?.unread ?? 0;
  const conversations = snap?.conversations ?? [];
  const query = search.trim().toLowerCase();
  const matches = (p: ChatPerson) => !query || p.name.toLowerCase().includes(query);
  const recent = conversations.filter((c) => matches(c.with));
  const talking = new Set(conversations.map((c) => c.with.id));
  const others = (snap?.people ?? []).filter((p) => !talking.has(p.id) && matches(p));

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => go({ open: true })}
        aria-label={unread ? `Messages, ${unread} unread` : "Messages"}
        className="fixed bottom-4 right-4 z-40 flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-lg transition-colors hover:bg-brand-700 print:hidden sm:bottom-6 sm:right-6"
      >
        <Icon name="chat" className="h-6 w-6" />
        {unread ? (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-brand bg-surface px-1 text-[11px] font-bold leading-none text-brand-ink">{unread > 99 ? "99+" : unread}</span>
        ) : null}
      </button>
    );
  }

  return (
    <section
      aria-label="Messages"
      className="fixed bottom-0 right-0 z-40 flex h-[min(34rem,100dvh)] w-full flex-col overflow-hidden border border-line bg-surface text-ink shadow-2xl print:hidden sm:bottom-6 sm:right-6 sm:w-[22rem] sm:rounded-xl"
    >
      <header className="flex items-center gap-2 bg-brand px-3 py-2.5 text-white">
        {withId ? (
          <button type="button" onClick={() => go({ withId: null })} aria-label="Back to all messages" className="cursor-pointer rounded p-1 hover:bg-white/15">
            <Icon name="chevronLeft" className="h-5 w-5" />
          </button>
        ) : null}
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{withId ? (thread?.with.name ?? "Messages") : "Messages"}</h2>
        {thread ? <span className="text-xs text-white/80">{thread.with.roleLabel}</span> : null}
        <button type="button" onClick={() => go({ open: false })} aria-label="Close messages" className="cursor-pointer rounded p-1 hover:bg-white/15">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </header>

      {withId ? (
        <>
          <div
            ref={scroller}
            role="log"
            aria-live="polite"
            aria-label="Conversation"
            onScroll={(e) => {
              const el = e.currentTarget;
              stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
            }}
            className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-3"
          >
            {!thread ? <p className="m-auto text-sm text-muted">Loading…</p> : null}
            {thread && messages.length === 0 ? <p className="m-auto text-center text-sm text-muted">No messages yet. Say hello to {thread.with.name.split(" ")[0]}.</p> : null}
            {messages.map((m, i) => {
              const newDay = i === 0 || dayKey(messages[i - 1]!.at) !== dayKey(m.at);
              const lastMine = m.mine && !messages.slice(i + 1).some((x) => x.mine);
              return (
                <div key={m.id} className="flex flex-col gap-1.5">
                  {newDay ? <p className="my-1 self-center text-[11px] text-muted">{dayLabel(m.at)}</p> : null}
                  <div className={`flex flex-col ${m.mine ? "items-end" : "items-start"}`}>
                    <p className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm ${m.mine ? "rounded-br-sm bg-brand text-white" : "rounded-bl-sm bg-divider text-ink"}`}>{m.body}</p>
                    <span className="mt-0.5 text-[11px] text-muted">
                      {timeOf(m.at)}
                      {lastMine ? (m.seen ? " · Seen" : " · Sent") : ""}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          {thread && !thread.canReply ? (
            <p className="border-t border-line px-3 py-3 text-center text-xs text-ink-2">{thread.with.name} no longer has access to messages. You can read this chat but not reply.</p>
          ) : (
            <form
              className="border-t border-line p-2"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {error ? (
                <p role="alert" className="px-1 pb-1.5 text-xs text-brand-ink">
                  {error}
                </p>
              ) : null}
              <div className="flex items-end gap-2">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void submit();
                    }
                  }}
                  rows={1}
                  maxLength={MAX_LENGTH}
                  aria-label="Write a message"
                  placeholder="Write a message"
                  className="max-h-28 min-h-9 flex-1 resize-none rounded-2xl border border-line-input bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-placeholder"
                />
                <button
                  type="submit"
                  disabled={sending || draft.trim().length === 0}
                  aria-label="Send message"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Icon name="send" className="h-4 w-4" />
                </button>
              </div>
            </form>
          )}
        </>
      ) : (
        <>
          <div className="p-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search colleagues"
              aria-label="Search colleagues"
              className="h-9 w-full rounded-md border border-line-input bg-surface px-3 text-sm text-ink placeholder:text-placeholder"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-1">
            {!snap ? <p className="px-3 py-6 text-center text-sm text-muted">Loading…</p> : null}
            {snap && recent.length === 0 && others.length === 0 ? <p className="px-3 py-6 text-center text-sm text-muted">{query ? "No one matches that." : "No colleagues to write to yet."}</p> : null}
            {recent.length ? <p className="px-3 pb-1 pt-2 text-[11px] text-muted">Recent</p> : null}
            {recent.map((c) => (
              <ConversationRow key={c.with.id} c={c} onOpen={() => go({ withId: c.with.id })} />
            ))}
            {others.length ? <p className="px-3 pb-1 pt-2 text-[11px] text-muted">Colleagues</p> : null}
            {others.map((p) => (
              <button key={p.id} type="button" onClick={() => go({ withId: p.id })} className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-brand-tint">
                <Avatar name={p.name} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{p.name}</span>
                  <span className="block text-xs text-ink-2">{p.roleLabel}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="border-t border-line px-3 py-2 text-[11px] text-muted">Messages are deleted after 7 days.</p>
        </>
      )}
    </section>
  );
}

function ConversationRow({ c, onOpen }: { c: ChatConversation; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-brand-tint ${c.unread ? "bg-divider" : ""}`}>
      <Avatar name={c.with.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{c.with.name}</span>
        <span className={`block truncate text-xs ${c.unread ? "font-bold text-ink" : "text-ink-2"}`}>
          {c.last.mine ? "You: " : ""}
          {c.last.body}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-[11px] text-muted">{shortWhen(c.last.at)}</span>
        {c.unread ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold leading-none text-white">{c.unread}</span> : null}
      </span>
    </button>
  );
}
