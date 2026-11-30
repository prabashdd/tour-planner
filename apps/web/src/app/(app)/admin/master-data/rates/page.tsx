import type { Metadata } from "next";
import Link from "next/link";
import { Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { isRateFamily, listRateFamily, listSeasons, rateSubjects, RATE_FAMILY_INFO } from "@/modules/masterdata/server";
import { RATE_FAMILIES, type RateFamily } from "@/modules/masterdata";
import { money, SubNav } from "../ui";
import { RateForm } from "./rate-form";

export const metadata: Metadata = { title: "Rates" };

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);

export default async function RatesPage({ searchParams }: PageProps<"/admin/master-data/rates">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const sp = await searchParams;
  const familyParam = one(sp.family);
  const family: RateFamily = familyParam && isRateFamily(familyParam) ? familyParam : "VEHICLE_PER_KM";
  const showHistory = one(sp.history) === "1";
  const info = RATE_FAMILY_INFO[family];
  const [rows, subjects, seasons] = await Promise.all([listRateFamily(family, !showHistory), rateSubjects(family), listSeasons()]);
  const today = new Date().toISOString().slice(0, 10);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);

  return (
    <>
      <PageHeader title="Rates" description="Vehicle, mileage, guide, attraction, Tuk Tuk, package, promotion and miscellaneous cost rates. A new value never overwrites the old one: the old one ends the day before." />
      <SubNav current="/admin/master-data/rates" />

      <nav aria-label="Rate families" className="mb-5 flex flex-wrap gap-2">
        {RATE_FAMILIES.map((f) => (
          <Link
            key={f}
            href={`/admin/master-data/rates?family=${f}`}
            aria-current={f === family ? "page" : undefined}
            className={`inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold ${f === family ? "bg-ink text-surface" : "border border-line-input bg-surface hover:bg-brand-tint hover:text-brand-ink"}`}
          >
            {RATE_FAMILY_INFO[f].label}
          </Link>
        ))}
      </nav>

      <div className="flex flex-col gap-6">
        <Card title={info.label} description={info.help}>
          {rows.length === 0 ? (
            <EmptyState title="No rates yet">Use the form below to add the first one.</EmptyState>
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>For</th>
                  {info.seasonal ? <th className={TH}>Season</th> : null}
                  {info.kinds ? <th className={TH}>Kind</th> : null}
                  {info.byFeeClass ? <th className={TH}>Guests</th> : null}
                  <th className={`${TH} text-right`}>Amount</th>
                  <th className={TH}>From</th>
                  <th className={TH}>Until</th>
                  <th className={TH}>Source</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className={TD}>{r.subject}</td>
                    {info.seasonal ? <td className={TD}>{r.season ?? "Any"}</td> : null}
                    {info.kinds ? <td className={TD}>{r.kind?.replaceAll("_", " ").toLowerCase()}</td> : null}
                    {info.byFeeClass ? <td className={TD}>{r.feeClass ? r.feeClass.toLowerCase() : "All"}</td> : null}
                    <td className={`${TD} text-right tabular-nums`}>{money(r.amount, r.currency)}</td>
                    <td className={TD}>{r.effectiveFrom}</td>
                    <td className={TD}>{r.effectiveTo ?? <span className="text-muted">Current</span>}</td>
                    <td className={TD}>{r.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : r.source.toLowerCase()}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          <p className="mt-3 text-sm">
            <Link href={`/admin/master-data/rates?family=${family}${showHistory ? "" : "&history=1"}`} className="font-semibold text-link hover:text-link-hover">
              {showHistory ? "Show current rates only" : "Show earlier rates too"}
            </Link>
            {rows.length >= 600 ? " (first 600 rows shown)" : ""}
          </p>
        </Card>

        {canWrite ? (
          <Card title="Set a new rate" description="Pick what it is for and when it starts. If a rate is already current for that combination it ends the day before.">
            <RateForm
              family={family}
              today={today}
              subjects={subjects}
              seasons={seasons.map((s) => ({ id: s.id, label: s.name }))}
              subjectLabel={family === "VEHICLE_PER_KM" ? "Vehicle Rate" : info.subject === "none" ? "" : info.subject.replace("_", " ")}
              seasonal={info.seasonal}
              byFeeClass={info.byFeeClass}
              kinds={info.kinds}
              currency={info.currency}
              subjectOptional={family === "GUIDE_ACCOMMODATION"}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}
