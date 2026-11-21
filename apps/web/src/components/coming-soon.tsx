import { PageHeader, Card } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";

/** A screen that exists in the navigation but is built in a later phase. Says which, so nobody wonders. */
export function ComingSoon({ title, phase, children }: { title: string; phase: string; children?: React.ReactNode }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status="review" label="Coming soon" />
          <span className="text-sm text-muted">Planned for {phase}.</span>
        </div>
        {children ? <div className="mt-4 text-sm leading-6 text-ink-2">{children}</div> : null}
      </Card>
    </>
  );
}
