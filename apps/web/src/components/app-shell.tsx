"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { IdleSignOut } from "./idle-sign-out";
import { ThemeToggle } from "./theme-toggle";
import type { NavIcon } from "@/lib/navigation";

export type ShellNavItem = { label: string; href: string; icon: NavIcon };

type Props = {
  mainNav: ShellNavItem[];
  adminNav: ShellNavItem[];
  userName: string;
  roleLabel: string;
  envLabel: string | null;
  signOut: (formData: FormData) => void | Promise<void>;
  /** Minutes of no use after which the person is signed out (Settings; ADR 0060). */
  idleMinutes: number;
  /** The notification bell, rendered on the server. */
  bell?: ReactNode;
  /** The strip of the next days with Sri Lanka's holidays marked, at the left of the top bar on large screens (ADR 0071). */
  calendar?: ReactNode;
  /** Small readouts at the left of the top bar: the Colombo time, the exchange rate (ADR 0069). */
  widgets?: ReactNode;
  children: ReactNode;
};

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function NavGroup({ title, items, pathname, onNavigate }: { title: string; items: ShellNavItem[]; pathname: string; onNavigate: () => void }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-6 first:mt-0">
      <p className="px-3 pb-2 text-xs font-bold uppercase tracking-wider text-muted">{title}</p>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`flex h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors ${
                  active ? "bg-brand-tint text-brand-ink" : "text-ink-2 hover:bg-divider"
                }`}
              >
                <Icon name={item.icon} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The signed-in frame: sidebar (a drawer on phones), top bar with the user, theme and sign-out. */
export function AppShell({ mainNav, adminNav, userName, roleLabel, envLabel, signOut, idleMinutes, bell, widgets, calendar, children }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const signOutDialog = useRef<HTMLDialogElement>(null);
  const close = () => setOpen(false);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      {open ? <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={close} aria-hidden="true" /> : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-surface transition-transform lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-20 items-center justify-between px-5">
          <Link href="/" onClick={close} aria-label="Dashboard">
            <Image src="/brand/serene-travels-logo.svg" alt="Serene Travels" width={718} height={483} className="h-14 w-auto" unoptimized />
          </Link>
          <button type="button" onClick={close} aria-label="Close menu" className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-2 hover:bg-divider lg:hidden">
            <Icon name="close" />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-6">
          <NavGroup title="Menu" items={mainNav} pathname={pathname} onNavigate={close} />
          <NavGroup title="Administration" items={adminNav} pathname={pathname} onNavigate={close} />
        </nav>
        {envLabel ? <p className="border-t border-line px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted">{envLabel} environment</p> : null}
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex h-16 items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-6">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-2 hover:bg-divider lg:hidden">
            <Icon name="menu" />
          </button>
          {calendar ? <div className="hidden lg:block">{calendar}</div> : null}
          <div className="ml-auto flex shrink-0 items-center gap-3 whitespace-nowrap">
            {widgets ? <div className="flex items-center gap-5 border-r border-line pr-4">{widgets}</div> : null}
            <Link href="/account" aria-label="My account" title="My account" className="hidden rounded-md px-2 py-1 text-right hover:bg-brand-tint sm:block">
              <p className="text-sm font-bold leading-tight">{userName}</p>
              <p className="text-xs text-muted">{roleLabel}</p>
            </Link>
            {bell}
            <ThemeToggle />
            <button
              type="button"
              onClick={() => signOutDialog.current?.showModal()}
              aria-haspopup="dialog"
              className="inline-flex h-11 items-center gap-2 rounded-md border border-line bg-surface px-3.5 text-sm font-semibold text-ink-2 hover:bg-brand-tint hover:text-brand-ink"
            >
              <Icon name="logout" className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
            {/* Signing out asks first: a stray click should not end the session. A native dialog gives Escape, focus handling and a backdrop. */}
            <dialog
              ref={signOutDialog}
              aria-labelledby="sign-out-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) e.currentTarget.close(); // a click on the backdrop
              }}
              className="m-auto w-[min(24rem,calc(100vw-2rem))] whitespace-normal rounded-xl border border-line bg-surface p-6 text-ink shadow-xl backdrop:bg-black/50"
            >
              <h2 id="sign-out-title" className="text-lg font-bold">
                Sign out?
              </h2>
              <p className="mt-2 text-sm text-muted">You will need to sign in again to carry on. Drafts you have started are saved.</p>
              <form action={signOut} className="mt-5 flex justify-end gap-3">
                <button type="button" autoFocus onClick={() => signOutDialog.current?.close()} className="inline-flex h-11 items-center rounded-md border border-line-input bg-surface px-5 text-sm font-semibold text-ink hover:bg-brand-tint hover:text-brand-ink">
                  Stay signed in
                </button>
                <button type="submit" className="inline-flex h-11 items-center rounded-md bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-700">
                  Sign out
                </button>
              </form>
            </dialog>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
      <IdleSignOut idleMinutes={idleMinutes} signOut={signOut} />
    </div>
  );
}
