"use client";

import { useSyncExternalStore } from "react";

const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit", hour12: false });

/** The time as shown, so the clock re-renders only when the minute has changed. */
const snapshot = () => TIME.format(new Date());

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 15_000);
  return () => clearInterval(timer);
}

/**
 * The time in Colombo, in the top bar. Everyone works to Sri Lankan time (arrivals, check-ins, the day a booking closes), whichever country they open the portal
 * from. The date is not shown: the date strip beside the menu has it (ADR 0071). It shows nothing until the page is in the browser, so the server's own clock is
 * never printed.
 */
export function ColomboClock() {
  const time = useSyncExternalStore(subscribe, snapshot, () => "");
  return (
    <div className="hidden min-w-[4rem] text-right md:block" title="Time in Colombo, Sri Lanka" aria-label={time ? `Colombo time ${time}` : "Colombo time"}>
      <p className="text-sm font-bold leading-tight tabular-nums">{time || " "}</p>
      <p className="text-xs text-muted">Colombo</p>
    </div>
  );
}
