import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { requireUser } from "@/modules/identity/server";
import { kindLabel } from "@/modules/notification";
import { listInbox } from "@/modules/notification/server";
import { markAllReadAction, openNotificationAction } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

function when(date: Date): string {
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default async function NotificationsPage() {
  const user = await requireUser();
  const items = await listInbox(user);
  const unread = items.filter((i) => !i.read).length;
  return (
    <>
      <PageHeader
        title="Notifications"
        description="What the system has told you, newest first. The same messages are also sent to your email address."
        actions={
          unread ? (
            <form action={markAllReadAction}>
              <Button type="submit" variant="secondary">
                Mark all as read
              </Button>
            </form>
          ) : null
        }
      />
      {items.length === 0 ? (
        <EmptyState title="Nothing yet">You will be told here when a quotation changes status and something is yours to do.</EmptyState>
      ) : (
        <ul className="flex max-w-3xl flex-col gap-3">
          {items.map((n) => (
            <li key={n.id}>
              <Card className={n.current ? (n.read ? "" : "border-brand/40") : "opacity-60"}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted">
                      {kindLabel(n.kind)} · {when(n.createdAt)}
                      {n.current ? (n.read ? "" : " · New") : " · Earlier update"}
                    </p>
                    <h2 className="mt-1 text-base font-bold">{n.title}</h2>
                    <p className="mt-1 text-sm leading-6 text-ink-2">{n.body}</p>
                    {n.current ? null : <p className="mt-2 text-xs text-muted">A newer update about this quotation replaces this one. Act on the newer one.</p>}
                  </div>
                  {n.link && n.current ? (
                    <form action={openNotificationAction}>
                      <input type="hidden" name="id" value={n.id} />
                      <Button type="submit" variant={n.read ? "secondary" : "primary"}>
                        Open
                      </Button>
                    </form>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
