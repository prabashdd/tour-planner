import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { ADMIN_NAV, MAIN_NAV, visibleNav } from "@/lib/navigation";
import { displayName, hasPermission, PERMISSIONS, ROLE_LABELS } from "@/modules/identity";
import { requireUser } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { getEnv } from "@/modules/shared/server";
import { ColomboClock } from "@/components/colombo-clock";
import { ExchangeRateChip } from "@/components/exchange-rate-chip";
import { ChatBubble } from "@/components/chat-bubble";
import { NotificationBell } from "@/components/notification-bell";
import { PoyaPill, WeatherPill } from "@/components/top-bar-pills";
import { HolidayStrip } from "@/components/holiday-strip";
import { colomboToday, HOLIDAYS, HOLIDAYS_THROUGH } from "@/lib/holidays";
import { openBellAction } from "./notifications/actions";
import { sendMessageAction } from "./messaging/actions";
import { signOutAction } from "./actions";

// Everything signed-in reads the session, so it streams in behind this boundary.
export default function SignedInLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const env = getEnv().APP_ENV;
  const idleMinutes = Number(await getSetting("auth.session_idle_minutes"));
  const isLocal = env === "local";
  return (
    <>
    <AppShell
      mainNav={visibleNav(MAIN_NAV, user.permissions, isLocal).map(({ label, href, icon }) => ({ label, href, icon }))}
      adminNav={visibleNav(ADMIN_NAV, user.permissions, isLocal).map(({ label, href, icon }) => ({ label, href, icon }))}
      userName={displayName(user)}
      roleLabel={ROLE_LABELS[user.role]}
      envLabel={env === "production" ? null : env === "uat" ? "UAT" : "Local"}
      signOut={signOutAction}
      idleMinutes={idleMinutes}
      calendar={<HolidayStrip holidays={[...HOLIDAYS]} today={colomboToday()} through={HOLIDAYS_THROUGH} />}
      widgets={
        <>
          <PoyaPill />
          <Suspense fallback={null}>
            <WeatherPill />
          </Suspense>
          {/* Agents do not see rupee prices, so only the office roles see the rate (ADR 0069) */}
          {user.role === "AGENT" ? null : (
            <Suspense fallback={null}>
              <ExchangeRateChip />
            </Suspense>
          )}
          <ColomboClock />
        </>
      }
      bell={
        <Suspense fallback={null}>
          <NotificationBell user={user} onOpen={openBellAction} />
        </Suspense>
      }
    >
      {children}
    </AppShell>
    {/* The staff chat bubble (ADR 0081): only for roles that hold the permission; the server checks it again on every poll and send */}
    {hasPermission(user, PERMISSIONS.MESSAGING_USE) ? <ChatBubble send={sendMessageAction} /> : null}
    </>
  );
}

function ShellSkeleton() {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]" aria-hidden="true">
      <div className="hidden border-r border-line bg-surface lg:block" />
      <div className="flex flex-col">
        <div className="h-16 border-b border-line bg-surface" />
        <div className="space-y-4 p-8">
          <div className="h-9 w-1/3 animate-pulse rounded-md bg-divider" />
          <div className="h-40 animate-pulse rounded-lg bg-divider" />
        </div>
      </div>
    </div>
  );
}
