import type { SessionUser } from "@/modules/identity";
import { unreadCount } from "@/modules/notification/server";
import { Icon } from "./icons";

/** The bell in the top bar: opens the person's notifications, with how many are unread. Opening it marks them all as seen, so the number clears. */
export async function NotificationBell({ user, onOpen }: { user: SessionUser; /** Marks the notifications as seen and goes to them. */ onOpen: () => Promise<void> }) {
  const unread = await unreadCount(user);
  return (
    <form action={onOpen}>
      <button
        type="submit"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border border-line bg-surface text-ink-2 transition-colors hover:bg-brand-tint hover:text-brand-ink"
      >
        <Icon name="bell" />
        {unread ? (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold leading-none text-white">{unread > 99 ? "99+" : unread}</span>
        ) : null}
      </button>
    </form>
  );
}
