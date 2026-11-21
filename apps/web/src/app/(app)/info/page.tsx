import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Info" };

export default async function InfoPage() {
  await requirePagePermission(PERMISSIONS.INFO_VIEW);
  return (
    <ComingSoon title="Info" phase="Phase 5">
      Reference information for Agents: destinations, hotels, activities, transport, guides, travel tips, visa and weather (FR-16).
    </ComingSoon>
  );
}
