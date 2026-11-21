import { after } from "next/server";
import { runNotificationWork } from "@/modules/notification/server";

/**
 * Run the notification work as soon as the response has gone out, so the person who clicked does not wait for it and the
 * Agent is told within seconds. The cron job is the safety net if this is lost (ADR 0011). Never throws.
 */
export function notifySoon(): void {
  after(async () => {
    try {
      await runNotificationWork();
    } catch (error) {
      console.error("Notification work failed", error);
    }
  });
}
