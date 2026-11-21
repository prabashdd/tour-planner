import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { activeRoutesConfig } from "@/modules/masterdata/server";
import { LiveDistanceFinder } from "./live-distance";

/**
 * "Find live" for a drive in the wizard: shown to planners only when live distances are set up and switched on in Settings.
 * `fieldName` is the distance input it fills when the planner chooses to use Google's figure.
 */
export async function LiveDistanceButton({ fromId, toId, fieldName }: { fromId: number; toId: number; fieldName: string }) {
  if (!(await activeRoutesConfig())) return null;
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, PERMISSIONS.QUOTATION_CREATE)) return null;
  return <LiveDistanceFinder fromId={fromId} toId={toId} fieldName={fieldName} />;
}
