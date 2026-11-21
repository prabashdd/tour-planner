import type { Metadata } from "next";
import { Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listFleet, type ExpiryState } from "@/modules/masterdata/server";
import { SubNav } from "../ui";

export const metadata: Metadata = { title: "Vehicles and drivers" };

function Expiry({ date, state }: { date: string | null; state: ExpiryState }) {
  if (state === "unknown") return <span className="text-muted">Not recorded</span>;
  return (
    <span className="inline-flex items-center gap-2">
      {date}
      {state === "expired" ? <StatusBadge status="cancelled" label="Expired" /> : state === "soon" ? <StatusBadge status="review" label="Due within 30 days" /> : null}
    </span>
  );
}

export default async function FleetPage() {
  await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const today = new Date().toISOString().slice(0, 10);
  const { vehicles, drivers, vehicleTypes } = await listFleet(today);
  const alerts = vehicles.filter((v) => v.active && (v.insuranceState === "expired" || v.insuranceState === "soon" || v.licenseState === "expired" || v.licenseState === "soon")).length;

  return (
    <>
      <PageHeader title="Vehicles and drivers" description="The fleet with insurance and revenue licence expiry alerts, and the vehicle capacities and guide rules quotations use (FR-6, FR-17)." />
      <SubNav current="/admin/master-data/fleet" />
      <div className="flex flex-col gap-6">
        <Card title="Vehicle types" description="The smallest type that seats the guests plus the guide is chosen. Mini Coach and larger need a National Guide.">
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Type</th>
                <th className={TH}>Seats</th>
                <th className={TH}>Guide</th>
              </tr>
            </thead>
            <tbody>
              {vehicleTypes.map((t) => (
                <tr key={t.id}>
                  <td className={TD}>{t.name}</td>
                  <td className={TD}>
                    {t.minCapacity} to {t.maxCapacity}
                  </td>
                  <td className={TD}>{t.guideRule === "OPTIONAL" ? "Optional" : "National Guide compulsory"}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>

        <Card title={`Vehicles (${vehicles.length})`} description={alerts ? `${alerts} active vehicle${alerts === 1 ? " has" : "s have"} a document that is expired or due soon.` : "No document is expired or due soon."}>
          {vehicles.length === 0 ? (
            <EmptyState title="No vehicles" />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>Registration</th>
                  <th className={TH}>Type</th>
                  <th className={TH}>Driver</th>
                  <th className={TH}>Insurance expiry</th>
                  <th className={TH}>Revenue licence expiry</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id}>
                    <td className={TD}>
                      <strong>{v.registrationNo}</strong>
                      <div className="text-xs text-muted">
                        {v.seats} seats · {v.method.toLowerCase()}
                        {v.active ? "" : " · inactive"}
                      </div>
                    </td>
                    <td className={TD}>{v.type}</td>
                    <td className={TD}>{v.driver ?? <span className="text-muted">-</span>}</td>
                    <td className={TD}>
                      <Expiry date={v.insuranceExpiry} state={v.insuranceState} />
                    </td>
                    <td className={TD}>
                      <Expiry date={v.licenseExpiry} state={v.licenseState} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>

        <Card title={`Drivers (${drivers.length})`}>
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Name</th>
                <th className={TH}>Phone</th>
                <th className={TH}>Licence</th>
                <th className={TH}>Role</th>
              </tr>
            </thead>
            <tbody>
              {drivers.map((d) => (
                <tr key={d.id}>
                  <td className={TD}>
                    {d.name}
                    {d.active ? "" : <span className="ml-2 text-xs text-muted">inactive</span>}
                  </td>
                  <td className={TD}>{d.phone ?? <span className="text-muted">-</span>}</td>
                  <td className={TD}>{d.licenseNo ?? <span className="text-muted">-</span>}</td>
                  <td className={TD}>{d.isChauffeurGuide ? "Driver, chauffeur guide" : d.role.toLowerCase()}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>
    </>
  );
}
