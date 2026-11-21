import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Plan Tour" };

export default async function PlanTourPage() {
  await requirePagePermission(PERMISSIONS.QUOTATION_CREATE);
  return (
    <ComingSoon title="Plan Tour" phase="Phase 3 (quotation)">
      The planning wizard: tour details, accommodation, meals, transport and guide, activities, and the priced quotation.
    </ComingSoon>
  );
}
