import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandLogo } from "@/components/brand-logo";

// The client's itinerary link: no login, no navigation into the portal, and kept out of search engines and referrers.
export const metadata: Metadata = {
  title: "Your itinerary",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
          <BrandLogo className="h-12 w-auto" />
          <span className="text-sm font-semibold text-muted">Your itinerary</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-divider" aria-hidden="true" />}>{children}</Suspense>
      </main>
    </div>
  );
}
