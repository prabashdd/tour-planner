import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listInclusionTypes, listReference } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { saveInclusionTypeAction, saveNationalityAction, saveSeasonAction } from "./actions";

export const metadata: Metadata = { title: "Reference lists" };
const BASE = "/admin/master-data/reference";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = (v: string | null) => (v ? `${Number(v.slice(3))} ${MONTHS[Number(v.slice(0, 2)) - 1]}` : "");
const FEE_LABEL = { LOCAL: "Local (Sri Lankan)", SAARC: "SAARC", FOREIGN: "Foreign" } as const;

export default async function ReferencePage({ searchParams }: PageProps<"/admin/master-data/reference">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const [r, inclusions] = await Promise.all([listReference(), listInclusionTypes()]);
  const nationalityCode = one(sp.nationality);
  const nationality = nationalityCode && nationalityCode !== "new" ? r.nationalities.find((n) => n.code === nationalityCode) : undefined;
  const seasonId = numParam(sp.season);
  const season = seasonId ? r.seasons.find((s) => s.id === seasonId) : undefined;
  const inclusionId = numParam(sp.inclusion);
  const inclusion = inclusionId ? inclusions.find((i) => i.id === inclusionId) : undefined;

  return (
    <>
      <PageHeader title="Reference lists" description="Seasons, nationalities, hotel inclusions, meal plans and cost types. Rates for these are on the Rates page. Expressways, their vehicle categories and tolls have their own page." />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      <div className="flex flex-col gap-6">
        {canWrite && (season || one(sp.season) === "new") ? (
          <Card title={season ? `Edit ${season.name}` : "New season"} description="Dates repeat every year. Seasons cannot overlap.">
            <ManagedForm
              action={saveSeasonAction}
              hidden={season ? { id: season.id } : {}}
              cancelHref={BASE}
              values={season ? { name: season.name, startMd: season.startMd, endMd: season.endMd } : {}}
              fields={[
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "text", name: "startMd", label: "Starts (month-day)", placeholder: "04-01", required: true, hint: "For example 04-01 for 1 April" },
                { kind: "text", name: "endMd", label: "Ends (month-day)", placeholder: "10-31", required: true, hint: "Included. A range may run over New Year (11-01 to 03-31)" },
              ]}
            />
          </Card>
        ) : null}
        <Card title="Seasons" description="Used for season-based rates (vehicles, guide accommodation, promotions). A date that is in no season falls under Standard (FR-17.6).">
          {canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?season=new`} variant="secondary">
                New season
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Season</th>
                <th className={TH}>Runs</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {r.seasons.map((s) => (
                <tr key={s.id}>
                  <td className={TD}>{s.name}</td>
                  <td className={TD}>{s.startMd ? `${md(s.startMd)} to ${md(s.endMd)}` : "All year (used when no other season matches)"}</td>
                  {canWrite ? (
                    <td className={TD}>
                      {s.startMd ? (
                        <Link href={`${BASE}?season=${s.id}`} className="font-semibold text-link hover:text-link-hover">
                          Edit
                        </Link>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>

        {canWrite && (nationality || nationalityCode === "new") ? (
          <Card title={nationality ? `Edit ${nationality.name}` : "New nationality"}>
            <ManagedForm
              action={saveNationalityAction}
              cancelHref={BASE}
              values={nationality ? { code: nationality.code, name: nationality.name, feeClass: nationality.feeClass, market: nationality.market, active: nationality.active } : { feeClass: "FOREIGN", active: true }}
              fields={[
                { kind: "text", name: "code", label: "Country code", required: true, placeholder: "GB", hint: "2 or 3 letters. Saving an existing code updates it (a demo row becomes real)." },
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "select", name: "feeClass", label: "Attraction fee class", options: Object.entries(FEE_LABEL).map(([value, label]) => ({ value, label })) },
                { kind: "text", name: "market", label: "Hotel market", hint: "Only for markets with their own hotel rates, such as RUSSIA_CIS. Leave blank otherwise." },
                { kind: "checkbox", name: "active", label: "Offered when planning" },
              ]}
            />
          </Card>
        ) : null}
        <Card title="Nationalities" description="The fee class decides which attraction and sightseeing fee applies (FR-2.2, FR-18.3); the hotel market selects the rate periods a hotel has for that market.">
          {canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?nationality=new`} variant="secondary">
                New nationality
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Nationality</th>
                <th className={TH}>Fee class</th>
                <th className={TH}>Hotel market</th>
                <th className={TH}>Status</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {r.nationalities.map((n) => (
                <tr key={n.code}>
                  <td className={TD}>
                    {n.name} ({n.code}) {n.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                  </td>
                  <td className={TD}>{FEE_LABEL[n.feeClass as keyof typeof FEE_LABEL]}</td>
                  <td className={TD}>{n.market ?? <span className="text-muted">General</span>}</td>
                  <td className={TD}>{n.active ? <StatusBadge status="confirmed" label="Offered" /> : <StatusBadge status="draft" label="Hidden" />}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?nationality=${n.code}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>

        {canWrite && (inclusion || one(sp.inclusion) === "new") ? (
          <Card title={inclusion ? `Edit ${inclusion.name}` : "New hotel inclusion"}>
            <ManagedForm
              action={saveInclusionTypeAction}
              hidden={inclusion ? { id: inclusion.id } : {}}
              cancelHref={BASE}
              values={inclusion ? { name: inclusion.name, description: inclusion.description } : {}}
              fields={[
                { kind: "text", name: "name", label: "Name", required: true, placeholder: "Wellness Spa access" },
                { kind: "text", name: "description", label: "Description" },
              ]}
            />
          </Card>
        ) : null}
        <Card title="Hotel inclusions" description="Things a hotel can offer as separate lines on a quotation, such as yoga sessions (FR-3.13, FR-17.8). Which hotel offers which is set on each hotel's Edit page.">
          {canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?inclusion=new`} variant="secondary">
                New inclusion
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Inclusion</th>
                <th className={TH}>Offered by</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {inclusions.map((i) => (
                <tr key={i.id}>
                  <td className={TD}>
                    {i.name}
                    {i.description ? <div className="text-xs text-muted">{i.description}</div> : null}
                  </td>
                  <td className={TD}>{i.hotels} hotels</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?inclusion=${i.id}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Meal plans" description="Fixed codes used in the hotels' rates.">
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
          <Card title="Miscellaneous cost types (FR-18)" description="The fixed list the Manager picks from; their rates are on the Rates page.">
            <ul className="list-disc pl-5 text-sm">
              {r.miscCostTypes.map((m) => (
                <li key={m.id}>
                  {m.name}
                  {m.byNationality ? <span className="text-muted"> (varies by nationality)</span> : null}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">
              Promotions and packages have their own pages:{" "}
              <Link href="/admin/master-data/promotions" className="font-semibold text-link hover:text-link-hover">
                Promotions
              </Link>
              ,{" "}
              <Link href="/admin/master-data/packages" className="font-semibold text-link hover:text-link-hover">
                Packages
              </Link>
              .
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
