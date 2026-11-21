import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";
import { PERMISSIONS } from "@/modules/identity";
import { requireAnyPagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Quotations" };

export default async function QuotationsPage() {
  await requireAnyPagePermission([
    PERMISSIONS.QUOTATION_CREATE,
    PERMISSIONS.QUOTATION_VIEW_TEAM,
    PERMISSIONS.QUOTATION_VIEW_ALL,
    PERMISSIONS.QUOTATION_REVIEW,
  ]);
  return (
    <ComingSoon title="Quotations" phase="Phase 3 (quotation)">
      Drafts, quotations waiting for review, finalized quotations and the Manager review queue (FR-8, FR-10).
    </ComingSoon>
  );
}
