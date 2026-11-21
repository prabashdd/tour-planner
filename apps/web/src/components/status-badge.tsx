/** Lifecycle statuses from FRS section 2.4. Colours are tokens; none of them uses the brand red. */
const STATUS = {
  draft: { label: "Draft", style: "bg-status-draft-bg text-status-draft-fg" },
  review: { label: "Submitted for review", style: "bg-status-review-bg text-status-review-fg" },
  finalized: { label: "Finalized", style: "bg-status-finalized-bg text-status-finalized-fg" },
  confirmed: { label: "Confirmed", style: "bg-status-confirmed-bg text-status-confirmed-fg" },
  progress: { label: "In progress", style: "bg-status-progress-bg text-status-progress-fg" },
  completed: { label: "Completed", style: "bg-status-completed-bg text-status-completed-fg" },
  cancelled: { label: "Cancelled", style: "bg-status-cancelled-bg text-status-cancelled-fg" },
} as const;

export type StatusKey = keyof typeof STATUS;

export function StatusBadge({ status, label }: { status: StatusKey; label?: string }) {
  const { label: defaultLabel, style } = STATUS[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>
      {label ?? defaultLabel}
    </span>
  );
}
