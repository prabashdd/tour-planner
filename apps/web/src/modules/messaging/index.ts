/**
 * messaging - public API (isomorphic: limits and the shapes the chat bubble shows).
 *
 * Owns: person-to-person text messages between office staff (ADR 0081). Who may use it is the `messaging_use_access` permission of identity.
 * Everything that touches the database is in ./server.
 */
export const MODULE = "messaging" as const;

/** A message is deleted this many days after it was sent. */
export const RETENTION_DAYS = 7;
export const MAX_MESSAGE_LENGTH = 2000;

export type ChatMessage = {
  id: string;
  /** ISO time. */
  at: string;
  mine: boolean;
  body: string;
  /** Mine only: the other person has opened the conversation since. */
  seen: boolean;
};

export type ChatPerson = { id: string; name: string; roleLabel: string };

export type ChatConversation = {
  with: ChatPerson;
  last: { body: string; at: string; mine: boolean };
  unread: number;
  /** False once the other person has lost access: the chat can be read, not answered. */
  canReply: boolean;
};

/** What the bubble polls for. `thread` is present only when a conversation is open. */
export type ChatSnapshot = {
  unread: number;
  conversations: ChatConversation[];
  people: ChatPerson[];
  thread?: { with: ChatPerson; canReply: boolean; messages: ChatMessage[] };
};
