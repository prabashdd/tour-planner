import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getDriver, getVehicle, listExpresswayCategories, listFleet, type ExpiryState } from "@/modules/masterdata/server";
import { ImagesCard } from "../images-card";
import { numParam, one, SubNav } from "../ui";
import { saveDriverAction, saveVehicleAction, saveVehicleTypeAction } from "./actions";

export const metadata: Metadata = { title: "Vehicles and drivers" };
const BASE = "/admin/master-data/fleet";

function Expiry({ date, state }: { date: string | null; state: ExpiryState }) {
  if (state === "unknown") return <span className="text-muted">Not recorded</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {date}
      {state === "expired" ? <StatusBadge status="cancelled" label="Expired" /> : state === "soon" ? <StatusBadge status="review" label="Due within 30 days" /> : null}
    </span>
  );
}

export default async function FleetPage({ searchParams }: PageProps<"/admin/master-data/fleet">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const [{ vehicles, drivers, vehicleTypes }, categories] = await Promise.all([listFleet(today), listExpresswayCategories()]);
  const categoryName = (n: number) => `Category ${String(n).padStart(2, "0")}: ${categories.find((c) => c.category === n)?.name ?? ""}`.replace(/: $/, "");

  const vehicleId = numParam(sp.vehicle);
  const driverId = numParam(sp.driver);
  const typeId = numParam(sp.type);
  const [vehicle, driver] = await Promise.all([vehicleId ? getVehicle(vehicleId) : null, driverId ? getDriver(driverId) : null]);
  const type = typeId ? vehicleTypes.find((t) => t.id === typeId) : undefined;
  const alerts = vehicles.filter((v) => v.active && (v.insuranceState === "expired" || v.insuranceState === "soon" || v.licenseState === "expired" || v.licenseState === "soon")).length;

  return (
    <>
      <PageHeader title="Vehicles and drivers" description="The fleet with insurance and revenue licence expiry alerts, and the vehicle capacities and guide rules quotations use (FR-6, FR-17)." />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      <div className="flex flex-col gap-6">
        {canWrite && (type || one(sp.type) === "new") ? (
          <Card title={type ? `Edit ${type.name}` : "New vehicle type"}>
            <ManagedForm
              action={saveVehicleTypeAction}
              hidden={type ? { id: type.id } : {}}
              cancelHref={BASE}
              values={type ? { name: type.name, minCapacity: type.minCapacity, maxCapacity: type.maxCapacity, suggestMaxCapacity: type.suggestMaxCapacity, guideRule: type.guideRule, expresswayCategory: type.expresswayCategory } : { guideRule: "OPTIONAL", expresswayCategory: 1 }}
              fields={[
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "select", name: "guideRule", label: "Guide", options: [{ value: "OPTIONAL", label: "Optional" }, { value: "NATIONAL_COMPULSORY", label: "Driver + National Guide compulsory" }] },
                { kind: "select", name: "expresswayCategory", label: "Expressway toll category", hint: "The toll the Manager's expressway calculator charges this vehicle by", options: categories.map((c) => ({ value: String(c.category), label: categoryName(c.category) })) },
                { kind: "number", name: "minCapacity", label: "Smallest group (seats)", required: true, inputMode: "numeric" },
                { kind: "number", name: "maxCapacity", label: "Largest group (seats)", required: true, inputMode: "numeric" },
                { kind: "number", name: "suggestMaxCapacity", label: "Suggest up to (seats)", hint: "Blank = the largest group. The 33-seat bus is suggested up to 24 because luggage takes room", inputMode: "numeric" },
              ]}
            />
          </Card>
        ) : null}
        {canWrite && type ? <ImagesCard subject="vehicle_type" subjectId={type.id} name={type.name} canWrite={canWrite} /> : null}

        <Card
          title="Vehicle types"
          description="The smallest type that seats the guests plus the guide is chosen. Mini Coach and larger need a Driver + National Guide. Rates per km are on the Rates page."
        >
          {canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?type=new`} variant="secondary">
                New vehicle type
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Type</th>
                <th className={TH}>Seats</th>
                <th className={TH}>Guide</th>
                <th className={TH}>Expressway toll</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {vehicleTypes.map((t) => (
                <tr key={t.id}>
                  <td className={TD}>{t.name}</td>
                  <td className={TD}>
                    {t.minCapacity} to {t.maxCapacity}
                    {t.suggestMaxCapacity ? ` (suggested up to ${t.suggestMaxCapacity})` : ""}
                  </td>
                  <td className={TD}>{t.guideRule === "OPTIONAL" ? "Optional" : "Driver + National Guide compulsory"}</td>
                  <td className={TD}>{categoryName(t.expresswayCategory)}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?type=${t.id}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>

        {canWrite && (vehicle || one(sp.vehicle) === "new") ? (
          <Card title={vehicle ? `Edit ${vehicle.registrationNo}` : "New vehicle"}>
            <ManagedForm
              action={saveVehicleAction}
              hidden={vehicle ? { id: vehicle.id } : {}}
              cancelHref={BASE}
              values={
                vehicle
                  ? { registrationNo: vehicle.registrationNo, typeId: vehicle.typeId, seatingCapacity: vehicle.seatingCapacity, method: vehicle.method, ownerName: vehicle.ownerName, insuranceCompany: vehicle.insuranceCompany, policyNumber: vehicle.policyNumber, insuranceExpiry: vehicle.insuranceExpiry, revenueLicenseExpiry: vehicle.revenueLicenseExpiry, driverId: vehicle.driverId, active: vehicle.active }
                  : { method: "CONTRACTED", active: true }
              }
              fields={[
                { kind: "text", name: "registrationNo", label: "Registration number", required: true },
                { kind: "select", name: "typeId", label: "Type", required: true, blankLabel: "Choose…", options: vehicleTypes.map((t) => ({ value: String(t.id), label: `${t.name} (${t.minCapacity} to ${t.maxCapacity} seats)` })) },
                { kind: "number", name: "seatingCapacity", label: "Seats", required: true, inputMode: "numeric" },
                { kind: "select", name: "method", label: "Arrangement", options: [{ value: "CONTRACTED", label: "Contracted" }, { value: "OWNED", label: "Owned" }] },
                { kind: "text", name: "ownerName", label: "Owner" },
                { kind: "select", name: "driverId", label: "Usual driver", blankLabel: "None", options: drivers.map((d) => ({ value: String(d.id), label: d.name })) },
                { kind: "text", name: "insuranceCompany", label: "Insurance company" },
                { kind: "text", name: "policyNumber", label: "Policy number" },
                { kind: "date", name: "insuranceExpiry", label: "Insurance expires" },
                { kind: "date", name: "revenueLicenseExpiry", label: "Revenue licence expires" },
                { kind: "checkbox", name: "active", label: "In service" },
              ]}
            />
          </Card>
        ) : null}
        {canWrite && vehicle ? <ImagesCard subject="vehicle" subjectId={vehicle.id} name={vehicle.registrationNo} canWrite={canWrite} /> : null}

        <Card title={`Vehicles (${vehicles.length})`} description={alerts ? `${alerts} active vehicle${alerts === 1 ? " has" : "s have"} a document that is expired or due soon.` : "No document is expired or due soon."}>
          {canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?vehicle=new`} variant="secondary">
                New vehicle
              </LinkButton>
            </div>
          ) : null}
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
                  {canWrite ? <th className={TH} /> : null}
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id}>
                    <td className={TD}>
                      <strong>{v.registrationNo}</strong>
                      <div className="text-xs text-muted">
                        {v.seats} seats · {v.method.toLowerCase()}
                        {v.active ? "" : " · out of service"}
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
                    {canWrite ? (
                      <td className={TD}>
                        <Link href={`${BASE}?vehicle=${v.id}`} className="font-semibold text-link hover:text-link-hover">
                          Edit
                        </Link>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>

        {canWrite && (driver || one(sp.driver) === "new") ? (
          <Card title={driver ? `Edit ${driver.name}` : "New driver"}>
            <ManagedForm
              action={saveDriverAction}
              hidden={driver ? { id: driver.id } : {}}
              cancelHref={BASE}
              values={driver ? { name: driver.name, shortName: driver.shortName, phone: driver.phone, licenseNo: driver.licenseNo, role: driver.role, isChauffeurGuide: driver.isChauffeurGuide, active: driver.active } : { role: "DRIVER", active: true }}
              fields={[
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "text", name: "shortName", label: "Short name" },
                { kind: "text", name: "phone", label: "Phone" },
                { kind: "text", name: "licenseNo", label: "Driving licence number" },
                { kind: "select", name: "role", label: "Role", options: [{ value: "DRIVER", label: "Driver" }, { value: "ASSISTANT", label: "Assistant" }] },
                { kind: "checkbox", name: "isChauffeurGuide", label: "Chauffeur guide (drives and guides; 10-guest limit, FR-6.4)" },
                { kind: "checkbox", name: "active", label: "Working" },
              ]}
            />
          </Card>
        ) : null}

        <Card title={`Drivers (${drivers.length})`}>
          {canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?driver=new`} variant="secondary">
                New driver
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Name</th>
                <th className={TH}>Phone</th>
                <th className={TH}>Licence</th>
                <th className={TH}>Role</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {drivers.map((d) => (
                <tr key={d.id}>
                  <td className={TD}>
                    {d.name}
                    {d.active ? "" : <span className="ml-2 text-xs text-muted">not working</span>}
                  </td>
                  <td className={TD}>{d.phone ?? <span className="text-muted">-</span>}</td>
                  <td className={TD}>{d.licenseNo ?? <span className="text-muted">-</span>}</td>
                  <td className={TD}>{d.isChauffeurGuide ? "Driver, chauffeur guide" : d.role.toLowerCase()}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?driver=${d.id}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>
    </>
  );
}
