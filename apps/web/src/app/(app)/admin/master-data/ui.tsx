import Link from "next/link";
import type { ReactNode } from "react";

const SECTIONS = [
  { href: "/admin/master-data", label: "Overview" },
  { href: "/admin/master-data/hotels", label: "Hotels" },
  { href: "/admin/master-data/rates", label: "Rates" },
  { href: "/admin/master-data/rate-sync", label: "Rate sync" },
  { href: "/admin/master-data/destinations", label: "Destinations" },
  { href: "/admin/master-data/attractions", label: "Attractions" },
  { href: "/admin/master-data/distances", label: "Distances" },
  { href: "/admin/master-data/expressways", label: "Expressways" },
  { href: "/admin/master-data/fleet", label: "Vehicles and drivers" },
  { href: "/admin/master-data/guides", label: "Guides" },
  { href: "/admin/master-data/restaurants", label: "Restaurants" },
  { href: "/admin/master-data/special-requests", label: "Special requests" },
  { href: "/admin/master-data/arrival-charges", label: "Arrival charges" },
  { href: "/admin/master-data/technical-visits", label: "Technical visits" },
  { href: "/admin/master-data/agent-markup", label: "Agent markup" },
  { href: "/admin/master-data/packages", label: "Packages" },
  { href: "/admin/master-data/promotions", label: "Promotions" },
  { href: "/admin/master-data/info", label: "Info articles" },
  { href: "/admin/master-data/reference", label: "Reference lists" },
] as const;

/** The section tabs shown above every master data page. */
export function SubNav({ current }: { current: (typeof SECTIONS)[number]["href"] }) {
  return (
    <nav aria-label="Master data sections" className="mb-6 flex flex-wrap gap-2">
      {SECTIONS.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          aria-current={s.href === current ? "page" : undefined}
          className={`inline-flex h-10 items-center rounded-md px-4 text-sm font-semibold ${
            s.href === current ? "bg-brand text-white" : "border border-line-input bg-surface hover:bg-brand-tint hover:text-brand-ink"
          }`}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

export function Stat({ label, value, href, hint }: { label: string; value: ReactNode; href?: string; hint?: string }) {
  const body = (
    <>
      <div className="text-xs font-bold uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1 text-2xl font-extrabold">{value}</div>
      {hint ? <div className="mt-1 text-xs text-muted">{hint}</div> : null}
    </>
  );
  const cls = "rounded-lg border border-line bg-surface p-4";
  return href ? (
    <Link href={href} className={`${cls} block hover:border-brand`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function KeyValue({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs font-bold uppercase tracking-wider text-muted">{k}</dt>
          <dd className="mt-0.5 text-sm">{v === null || v === undefined || v === "" ? <span className="text-muted">-</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export const yesNo = (v: boolean | null | undefined): string => (v === null || v === undefined ? "Not stated" : v ? "Yes" : "No");
export const money = (amount: string, currency: string): string => `${currency === "PERCENT" ? "" : `${currency} `}${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency === "PERCENT" ? "%" : ""}`;

/** "Saved." banner shown after an edit redirects back to its list. */
export const SAVED_PARAM = "saved";

export const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);
export const numParam = (v: string | string[] | undefined): number | undefined => {
  const n = Number(one(v));
  return Number.isInteger(n) && n > 0 ? n : undefined;
};
