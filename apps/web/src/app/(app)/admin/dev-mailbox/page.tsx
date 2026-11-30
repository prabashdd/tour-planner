import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { desc } from "drizzle-orm";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { emailOutbox, getDb, getEnv } from "@/modules/shared/server";

export const metadata: Metadata = { title: "Dev mailbox" };

/** Local development only: the emails the system queued (reset links, Finalized and Returned notices), which stay here when no email service is set up. */
export default async function DevMailboxPage() {
  await requirePagePermission(PERMISSIONS.SETTINGS_MANAGE);
  if (getEnv().APP_ENV !== "local") notFound();

  const mails = await getDb().select().from(emailOutbox).orderBy(desc(emailOutbox.createdAt)).limit(30);
  return (
    <>
      <PageHeader title="Dev mailbox" description="Local only. With no email service set (Settings > Email service), nothing leaves this machine: every message the system sends is listed here instead." />
      {mails.length === 0 ? (
        <EmptyState title="No emails yet">Ask for a password reset, or finalize a quotation, to see one here.</EmptyState>
      ) : (
        <div className="flex max-w-3xl flex-col gap-4">
          {mails.map((m) => (
            <Card key={m.id} title={m.subject} description={`To ${m.toAddress} · ${m.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC · ${m.status}`}>
              <pre className="whitespace-pre-wrap break-words text-sm leading-6 text-ink-2">{m.bodyText}</pre>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
