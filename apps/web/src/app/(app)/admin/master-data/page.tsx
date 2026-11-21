import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Master data" };

export default async function MasterDataPage() {
  await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  return (
    <ComingSoon title="Master data" phase="Phase 2">
      Hotels and their contract rates (with the Google Sheet sync), vehicles, drivers, guides, attractions, packages, promotions and distances (FR-17).
    </ComingSoon>
  );
}
