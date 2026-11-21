"use server";

import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { liveDistance, type LiveDistance } from "@/modules/masterdata/server";

/**
 * The road distance between two places from Google, as a suggestion for whoever is planning (an Agent, or a Manager in the
 * wizard or the costing sheet). One billed request per call, so it is only ever run from a button.
 */
export async function liveDistanceAction(fromId: number, toId: number): Promise<LiveDistance> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  return liveDistance(fromId, toId, actor.id);
}
