import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, PageHeader } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getOverview } from "@/modules/masterdata/server";
import { SubNav, Stat } from "./ui";

export const metadata: Metadata = { title: "Master data" };

export default async function MasterDataPage() {
  await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const o = await getOverview();
  return (
    <>
      <PageHeader title="Master data" description="The hotels, rates, vehicles, guides and attractions that quotations are priced from. Hotel rates are kept in the Google Sheet; everything else is edited here (FR-17)." />
      <SubNav current="/admin/master-data" />

      {o.contractsFlagged > 0 ? (
        <div className="mb-5">
          <Alert tone="info">
            {o.contractsFlagged} contract{o.contractsFlagged === 1 ? " has" : "s have"} disappeared from the Google Sheet. They are still quoted from until you end them on the hotel page.
          </Alert>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Hotels with rates" value={o.hotelsRated} href="/admin/master-data/hotels?scope=rated" hint={`${o.contractsActive} active contracts`} />
        <Stat label="Hotels without an active contract" value={o.hotelsShells.toLocaleString("en-US")} href="/admin/master-data/hotels?scope=unrated" hint="Never suggested until a contract is active" />
        <Stat label="Draft contracts" value={o.contractsDraft} href="/admin/master-data/hotels?scope=rated" hint="Not quoted from until activated" />
        <Stat label="Destinations" value={o.destinations} href="/admin/master-data/destinations" hint={`${o.destinationsOff} switched off`} />
        <Stat label="Vehicles" value={o.vehicles} href="/admin/master-data/fleet" hint={`${o.drivers} drivers`} />
        <Stat label="Guides" value={o.guides.toLocaleString("en-US")} href="/admin/master-data/guides" />
        <Stat label="Attractions" value={o.attractions} href="/admin/master-data/attractions" />
        <Stat label="Distances" value={o.distances.toLocaleString("en-US")} href="/admin/master-data/distances" hint={`${o.distancesSuspect} suspect rows ignored`} />
        <Stat label="Restaurants" value={o.restaurants} href="/admin/master-data/restaurants" />
        <Stat label="Packages" value={o.packages} href="/admin/master-data/packages" />
        <Stat label="Promotions" value={o.promotions} href="/admin/master-data/promotions" />
        <Stat label="Info articles" value={o.infoArticles} href="/admin/master-data/info" />
        <Stat label="Nationalities" value={o.nationalities} href="/admin/master-data/reference" hint="Add the real list before go-live" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Hotel rate sync" description="Head Office staff fill the Google Sheet from the hotels' contracts; the system reads it every night.">
          {o.lastSync ? (
            <p className="text-sm">
              Last run: <strong>{o.lastSync.status.toLowerCase()}</strong> on {o.lastSync.startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC.{" "}
              <Link href={`/admin/master-data/rate-sync/${o.lastSync.id}`} className="font-semibold text-link hover:text-link-hover">
                See what changed
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted">The sheet has not been read yet.</p>
          )}
          <p className="mt-3 text-sm">
            <Link href="/admin/master-data/rate-sync" className="font-semibold text-link hover:text-link-hover">
              Open rate sync
            </Link>
          </p>
        </Card>
        <Card title="Demo data" description="Invented hotels, fees and promotions so quotations can be tried before the real rates are loaded.">
          <p className="text-sm">
            {o.hotelsDemo} demo hotels and {o.demoRates} demo rates are loaded. Turn them off in{" "}
            <Link href="/admin/settings" className="font-semibold text-link hover:text-link-hover">
              Settings, System
            </Link>{" "}
            before go-live.
          </p>
          <p className="mt-3 text-sm">
            <Link href="/admin/master-data/demo-data" className="font-semibold text-link hover:text-link-hover">
              See what is still demo data
            </Link>
          </p>
        </Card>
      </div>
    </>
  );
}
