import Link from "next/link";
import type { SessionUser } from "@/modules/identity";
import { unreadCount } from "@/modules/notification/server";
import { Icon } from "./icons";

/** The bell in the top bar: a link to the person's notifications, with how many are unread. */
export async function NotificationBell({ user }: { user: SessionUser }) {
  const unread = await unreadCount(user);
  return (
    <Link
      href="/notifications"
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className="relative inline-flex h-11 w-11 items-center justify-center rounded-md border border-line bg-surface text-ink-2 transition-colors hover:bg-brand-tint hover:text-brand-ink"
    >
      <Icon name="bell" />
      {unread ? (
        <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold leading-none text-white">{unread > 99 ? "99+" : unread}</span>
      ) : null}
    </Link>
  );
}
