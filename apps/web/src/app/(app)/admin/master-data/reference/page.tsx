import type { Metadata } from "next";
import { Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listReference } from "@/modules/masterdata/server";
import { SubNav } from "../ui";

export const metadata: Metadata = { title: "Reference lists" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = (v: string | null) => (v ? `${Number(v.slice(3))} ${MONTHS[Number(v.slice(0, 2)) - 1]}` : "");

export default async function ReferencePage() {
  await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const r = await listReference();
  return (
    <>
      <PageHeader title="Reference lists" description="Seasons, nationalities, meal plans, miscellaneous cost types, promotions and packages. Rates for these are on the Rates page." />
      <SubNav current="/admin/master-data/reference" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Seasons" description="Date ranges repeat every year. A date that is in no range falls under Standard.">
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Season</th>
                <th className={TH}>Runs</th>
              </tr>
            </thead>
            <tbody>
              {r.seasons.map((s) => (
                <tr key={s.id}>
                  <td className={TD}>{s.name}</td>
                  <td className={TD}>{s.startMd ? `${md(s.startMd)} to ${md(s.endMd)}` : "All year (used when no other season matches)"}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
        <Card title="Meal plans">
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Code</th>
                <th className={TH}>Name</th>
              </tr>
            </thead>
            <tbody>
              {r.mealPlans.map((m) => (
                <tr key={m.code}>
                  <td className={TD}>{m.code}</td>
                  <td className={TD}>{m.name}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
        <Card title="Nationalities" description="Fee class decides which attraction and sightseeing fee applies; market selects a hotel's market contract.">
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Nationality</th>
                <th className={TH}>Fee class</th>
                <th className={TH}>Market</th>
              </tr>
            </thead>
            <tbody>
              {r.nationalities.map((n) => (
                <tr key={n.code}>
                  <td className={TD}>
                    {n.name} {n.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                  </td>
                  <td className={TD}>{n.feeClass.toLowerCase()}</td>
                  <td className={TD}>{n.market ?? <span className="text-muted">General</span>}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="Miscellaneous cost types (FR-18)">
            <ul className="list-disc pl-5 text-sm">
              {r.miscCostTypes.map((m) => (
                <li key={m.id}>
                  {m.name}
                  {m.byNationality ? <span className="text-muted"> (varies by nationality)</span> : null}
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Promotions (FR-19)">
            {r.promotions.length === 0 ? (
              <p className="text-sm text-muted">None.</p>
            ) : (
              <ul className="list-disc pl-5 text-sm">
                {r.promotions.map((p) => (
                  <li key={p.id}>
                    {p.name}, {p.validFrom} to {p.validTo}
                    {p.minGroupSize ? `, groups of ${p.minGroupSize}+` : ""}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Site tour packages">
            {r.packages.length === 0 ? (
              <p className="text-sm text-muted">None.</p>
            ) : (
              <ul className="list-disc pl-5 text-sm">
                {r.packages.map((p) => (
                  <li key={p.id}>{p.name}</li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
