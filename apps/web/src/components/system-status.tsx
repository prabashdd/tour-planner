import { connection } from "next/server";
import { getEnv, pingDb } from "@/modules/shared/server";
import { StatusBadge, type StatusKey } from "./status-badge";

const ENV_BADGE: Record<string, { status: StatusKey; label: string }> = {
  local: { status: "draft", label: "Local" },
  uat: { status: "review", label: "UAT" },
  production: { status: "confirmed", label: "Production" },
};

/** Request-time component: reads the environment and pings the database. Render it inside <Suspense>. */
export async function SystemStatus() {
  await connection();

  let env: string | null = null;
  let configured = true;
  try {
    env = getEnv().APP_ENV;
  } catch {
    configured = false;
  }
  const dbOk = configured ? await pingDb() : false;
  const badge = env ? ENV_BADGE[env] : undefined;

  return (
    <dl className="grid grid-cols-2 gap-4 text-sm">
      <div>
        <dt className="text-muted">Environment</dt>
        <dd className="mt-1">
          {badge ? <StatusBadge status={badge.status} label={badge.label} /> : <span className="font-semibold">Not configured</span>}
        </dd>
      </div>
      <div>
        <dt className="text-muted">Database</dt>
        <dd className="mt-1">
          <StatusBadge status={dbOk ? "confirmed" : "cancelled"} label={dbOk ? "Connected" : configured ? "Unreachable" : "Not configured"} />
        </dd>
      </div>
    </dl>
  );
}

export function SystemStatusSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4" aria-hidden="true">
      <div className="h-12 animate-pulse rounded-md bg-divider" />
      <div className="h-12 animate-pulse rounded-md bg-divider" />
    </div>
  );
}
