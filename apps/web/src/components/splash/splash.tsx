import Image from "next/image";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import type { SplashDesign } from "./designs";
import { SplashShell } from "./splash-shell";

/**
 * The four welcome screens (ADR 0039), drawn from the product owner's sketches. Their palette is their own (a night forest, the brand red, cream paper):
 * it does not follow the light and dark theme, because the photo and the postcard are what the eye is on. All text sits on a dark scrim, the red panel or
 * cream with dark ink, which keeps at least 4.5:1 contrast.
 */

const PHOTO_ALT = "A blue train crossing the Nine Arches Bridge in the hills of Ella";

function Photo({ position, className = "" }: { position: string; className?: string }) {
  return <Image src="/brand/splash-bridge.webp" alt={PHOTO_ALT} fill priority sizes="100vw" className={`object-cover ${className}`} style={{ objectPosition: position }} />;
}

function WhiteLogo({ className }: { className: string }) {
  return <Image src="/brand/serene-travels-logo-white.png" alt="Serene Travels" width={718} height={483} className={className} priority unoptimized />;
}

function Eyebrow({ className = "" }: { className?: string }) {
  return <span className={`text-xs font-semibold uppercase tracking-[0.18em] ${className}`}>Agent portal</span>;
}

const Progress = ({ className = "" }: { className?: string }) => (
  <div className={`h-0.5 bg-white/30 ${className}`}>
    <div className="splash-progress h-0.5 bg-white" />
  </div>
);

// ---------------------------------------------------------------------------------------------------------------------

function FullBleed() {
  return (
    <div className="relative h-full w-full">
      <Photo position="45% 45%" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#08140e]/40 via-transparent via-40% to-[#08140e]/90" />
      <WhiteLogo className="absolute left-6 top-8 h-auto w-28 sm:left-14 sm:top-10 sm:w-36" />
      <div className="absolute inset-x-6 bottom-24 flex max-w-2xl flex-col gap-4 sm:inset-x-14 sm:bottom-28">
        <Eyebrow className="text-[#f6c9d2]" />
        <h1 className="splash-serif text-5xl leading-[1.02] sm:text-6xl lg:text-7xl">Every journey begins with a good plan.</h1>
        <p className="max-w-md text-base leading-relaxed text-white/90 sm:text-lg">Quote a tour, confirm it with your Manager and follow it to the day the guests fly home.</p>
      </div>
      <span className="absolute bottom-24 right-14 hidden text-xs text-white/80 lg:block">Nine Arches Bridge, Ella</span>
      <div className="absolute inset-x-6 bottom-10 flex items-center gap-5 sm:inset-x-14">
        <Progress className="grow" />
        <span className="text-xs text-white/80">Preparing your portal</span>
      </div>
    </div>
  );
}

function Arch() {
  return (
    <div className="flex h-full w-full flex-col bg-[#f3eee4] lg:flex-row">
      <div className="flex shrink-0 flex-col justify-between gap-8 bg-brand p-6 text-white sm:p-10 lg:w-[47%] lg:p-14">
        <WhiteLogo className="h-auto w-28 sm:w-36" />
        <div className="flex flex-col gap-4 lg:gap-5">
          <Eyebrow className="text-[#fbd9df]" />
          <h1 className="splash-serif text-4xl leading-[1.04] sm:text-5xl lg:text-6xl">Plan it. Quote it. Send them on their way.</h1>
          <p className="hidden max-w-sm text-base leading-relaxed text-[#fdeaee] sm:block">One place for your quotations, your Manager&apos;s approval and the bookings that follow.</p>
        </div>
        <div className="hidden items-center gap-3.5 text-xs text-[#fbd9df] lg:flex">
          <span className="flex gap-1.5">
            <span className="h-2 w-2 rounded-full bg-white" />
            <span className="h-2 w-2 rounded-full bg-white" />
            <span className="splash-pulse h-2 w-2 rounded-full bg-white/40" />
          </span>
          Preparing your portal
        </div>
      </div>
      <div className="relative min-h-[34vh] flex-1">
        <div className="absolute bottom-0 left-1/2 h-[96%] w-[min(78%,440px)] translate-x-[calc(-50%+22px)] rounded-t-[999px] border-2 border-b-0 border-brand lg:h-[90%]" />
        <div className="absolute bottom-0 left-1/2 h-[96%] w-[min(78%,440px)] -translate-x-1/2 overflow-hidden rounded-t-[999px] bg-[#0b1a12] lg:h-[92%]">
          <Photo position="44% 50%" />
        </div>
        <span className="absolute left-10 top-8 hidden text-xs leading-relaxed text-[#5b5547] lg:block">
          Nine Arches Bridge
          <br />
          Ella, Sri Lanka
        </span>
      </div>
    </div>
  );
}

function Postcard() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-[#e9e1d1] p-4 sm:p-8">
      <div className="flex max-h-full w-full max-w-[1040px] -rotate-[1.2deg] flex-col gap-5 overflow-hidden bg-[#fbf8f2] p-4 shadow-xl sm:p-7 lg:h-[580px] lg:flex-row lg:gap-9">
        <div className="relative h-52 shrink-0 overflow-hidden bg-[#0b1a12] sm:h-72 lg:h-auto lg:w-[54%]">
          <Photo position="46% 50%" />
        </div>
        <div className="flex grow flex-col justify-between gap-5 text-[#2a2418]">
          <div className="flex items-start justify-between">
            <Image src="/brand/serene-travels-logo.svg" alt="Serene Travels" width={718} height={483} className="h-auto w-28 sm:w-36" priority unoptimized />
            <div className="flex h-20 w-16 flex-col items-center justify-center border-2 border-dashed border-brand text-brand sm:h-24 sm:w-20" aria-hidden>
              <span className="splash-serif text-3xl font-semibold leading-none">LK</span>
              <span className="text-[9px] uppercase tracking-[0.14em]">Sri Lanka</span>
            </div>
          </div>
          <div className="flex flex-col gap-3.5">
            <h1 className="splash-serif text-4xl italic leading-[1.02] sm:text-5xl lg:text-[3.5rem]">Greetings from Sri Lanka</h1>
            <p className="max-w-sm text-sm leading-relaxed text-[#5b5547] sm:text-[15px]">Your tours, from the first quotation to the last transfer, all in one portal.</p>
          </div>
          <div className="flex flex-col gap-2.5">
            <div className="h-px bg-[#d8cfbd]" />
            <div className="h-px bg-[#d8cfbd]" />
            <div className="flex justify-between text-xs text-[#6f6853]">
              <span>Nine Arches Bridge, Ella</span>
              <span>Preparing your portal</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Journey() {
  return (
    <div className="flex h-full w-full flex-col bg-[#0f1a14]">
      <div className="relative h-[52%] shrink-0 sm:h-[60%]">
        <Photo position="50% 40%" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0f1a14]/50 via-transparent via-35% to-[#0f1a14]" />
        <WhiteLogo className="absolute left-6 top-8 h-auto w-24 sm:left-14 sm:top-9 sm:w-32" />
        <span className="absolute bottom-3 right-6 hidden text-xs text-white/80 sm:block lg:right-14">Nine Arches Bridge, Ella</span>
      </div>
      <div className="flex grow flex-col justify-between gap-5 px-6 pb-8 pt-2 sm:px-14 sm:pb-10">
        <div className="flex items-end justify-between gap-6">
          <div className="flex flex-col gap-2.5">
            <Eyebrow className="text-[#f6c9d2]" />
            <h1 className="splash-serif text-4xl leading-[1.04] sm:text-5xl">Quote. Confirm. Travel.</h1>
          </div>
          <button type="button" className="hidden h-12 shrink-0 rounded-[10px] bg-brand px-7 text-[15px] font-semibold text-white hover:bg-brand-700 sm:inline-flex sm:items-center">
            Sign in
          </button>
        </div>
        <div>
          <div className="relative h-9" aria-hidden>
            <div className="absolute inset-x-0 top-[17px] h-0.5 bg-white/20" />
            <div className="splash-progress absolute left-0 top-[17px] h-0.5 bg-[#f44168]" />
            <span className="absolute left-0 top-[11px] h-3.5 w-3.5 rounded-full bg-[#f44168]" />
            <span className="absolute left-1/2 top-[11px] h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white/50 bg-[#0f1a14]" />
            <span className="absolute right-0 top-[11px] h-3.5 w-3.5 rounded-full border-2 border-white/50 bg-[#0f1a14]" />
            <svg className="splash-train absolute top-1 h-7 w-9" viewBox="0 0 36 28" fill="none">
              <rect x="1" y="5" width="34" height="14" rx="5" fill="#2f7fe0" />
              <rect x="6" y="8" width="6" height="5" rx="1" fill="#cfe4ff" />
              <rect x="15" y="8" width="6" height="5" rx="1" fill="#cfe4ff" />
              <rect x="24" y="8" width="6" height="5" rx="1" fill="#cfe4ff" />
              <circle cx="9" cy="22" r="3" fill="#f6f6f2" />
              <circle cx="27" cy="22" r="3" fill="#f6f6f2" />
            </svg>
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-white/80 sm:text-[13px]">
            <span>Quote the tour</span>
            <span>Your Manager approves</span>
            <span>The guests travel</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const VARIANTS: Record<SplashDesign, () => React.JSX.Element> = { FULL_BLEED: FullBleed, ARCH: Arch, POSTCARD: Postcard, JOURNEY: Journey };

/** The welcome screen for a design: covers the page, fades away by itself, can be skipped. */
export function Splash({ design }: { design: SplashDesign }) {
  const Variant = VARIANTS[design];
  return (
    <SplashShell>
      <Variant />
    </SplashShell>
  );
}
