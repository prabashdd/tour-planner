import Link from "next/link";

/** Previous / next links that keep the other query parameters (filters, search). */
export function Pagination({
  basePath,
  params,
  page,
  pageSize,
  total,
}: {
  basePath: string;
  params: Record<string, string | undefined>;
  page: number;
  pageSize: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const linkClass = "inline-flex h-10 items-center rounded-md border border-line-input bg-surface px-4 text-sm font-semibold hover:bg-brand-tint hover:text-brand-ink";
  const off = "inline-flex h-10 items-center rounded-md border border-line bg-surface px-4 text-sm font-semibold opacity-40";
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
      <span>
        {total === 0 ? "No results" : `Showing ${from}-${to} of ${total}`}
      </span>
      <span className="flex gap-2">
        {page > 1 ? (
          <Link className={linkClass} href={href(page - 1)}>
            Previous
          </Link>
        ) : (
          <span className={off}>Previous</span>
        )}
        {page < pages ? (
          <Link className={linkClass} href={href(page + 1)}>
            Next
          </Link>
        ) : (
          <span className={off}>Next</span>
        )}
      </span>
    </nav>
  );
}
