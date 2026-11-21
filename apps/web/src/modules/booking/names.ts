import { contactsFor } from "@/modules/identity/server";
import type { SessionUser } from "@/modules/identity";

/**
 * Display names for the people named on a booking (who accepted a clash). The actor has already been allowed to see the booking by loading
 * its quotation, so the names are shown to whoever may see it.
 */
export async function namesFor(_actor: SessionUser, ids: readonly string[]): Promise<Map<string, string>> {
  const contacts = await contactsFor(ids);
  return new Map([...contacts].map(([id, c]) => [id, `${c.firstName} ${c.lastName}`.trim()]));
}
