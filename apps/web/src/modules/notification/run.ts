import { deliverEmails, type DeliveryOutcome } from "./delivery";
import { processEvents } from "./process";

export type WorkOutcome = { events: { handled: number; failed: number }; emails: DeliveryOutcome };

/**
 * One pass of the notification work: react to new events, then send the emails. Called right after an action that
 * publishes an event (so the Agent is told within seconds) and by the cron job (the safety net). Safe to run twice at once.
 */
export async function runNotificationWork(): Promise<WorkOutcome> {
  const events = await processEvents();
  const emails = await deliverEmails();
  return { events, emails };
}
