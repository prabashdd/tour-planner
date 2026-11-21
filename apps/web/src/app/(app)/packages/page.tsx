import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "My Packages" };

export default async function PackagesPage() {
  await requirePagePermission(PERMISSIONS.PACKAGES_MANAGE);
  return (
    <ComingSoon title="My Packages" phase="Phase 5">
      Save a completed trip plan as a reusable template and start a new quotation from it (FR-15).
    </ComingSoon>
  );
}
