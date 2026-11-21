import { Suspense } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { SystemStatus, SystemStatusSkeleton } from "@/components/system-status";
import { ThemeToggle } from "@/components/theme-toggle";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-4 sm:px-10">
        <BrandLogo className="h-14 w-auto" />
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-6 pb-16 sm:px-10">
        <div className="w-full max-w-2xl rounded-lg border border-line bg-surface p-8 sm:p-10">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-ink">Agent System</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">
            Plan tours. Price them. Confirm bookings.
          </h1>
          <p className="mt-4 text-base leading-7 text-ink-2">
            The Serene Travels agent portal: build a day-by-day itinerary, get a live price in US dollars, send it for
            review, and turn the accepted quotation into a confirmed booking with its voucher and invoice.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled
              className="inline-flex h-11 items-center rounded-md bg-brand px-6 text-sm font-semibold text-white opacity-50"
            >
              Sign in
            </button>
            <span className="text-sm text-muted">Sign-in arrives with the next build step.</span>
          </div>

          <div className="mt-10 border-t border-divider pt-6">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-muted">System status</h2>
            <Suspense fallback={<SystemStatusSkeleton />}>
              <SystemStatus />
            </Suspense>
          </div>
        </div>
      </main>
    </div>
  );
}
