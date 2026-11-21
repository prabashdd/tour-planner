import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  await requirePagePermission(PERMISSIONS.REPORTS_VIEW);
  return <ComingSoon title="Reports" phase="Phase 5" />;
}
