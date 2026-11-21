import Image from "next/image";
import type { ReactNode } from "react";
import { ThemeToggle } from "./theme-toggle";

/** Split sign-in layout from the old front end: brand panel on the left (hidden on phones), the form on the right. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand p-12 text-white lg:flex">
        <Image src="/brand/serene-travels-logo-white.png" alt="Serene Travels" width={718} height={483} className="h-24 w-auto self-start" priority unoptimized />
        <div className="max-w-md">
          <h2 className="text-4xl font-extrabold leading-tight">Plan tours. Price them. Confirm bookings.</h2>
          <p className="mt-5 text-base leading-7 text-white/85">
            The agent portal for Serene Travels: build a day-by-day itinerary, see the price as you go, and turn an accepted quotation into
            a confirmed booking.
          </p>
        </div>
        <p className="text-sm text-white/70">Serene Travels (Pvt) Ltd</p>
      </aside>

      <main className="flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 sm:px-10">
          <Image src="/brand/serene-travels-logo.svg" alt="Serene Travels" width={718} height={483} className="h-12 w-auto lg:invisible" priority unoptimized />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-12 sm:px-10">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-7">
      <h1 className="text-3xl font-extrabold">{title}</h1>
      {subtitle ? <p className="mt-2 text-sm leading-6 text-muted">{subtitle}</p> : null}
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="h-9 w-2/3 animate-pulse rounded-md bg-divider" />
      <div className="h-11 animate-pulse rounded-md bg-divider" />
      <div className="h-11 animate-pulse rounded-md bg-divider" />
      <div className="h-11 animate-pulse rounded-md bg-divider" />
    </div>
  );
}
