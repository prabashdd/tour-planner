import type { Metadata } from "next";
import { SubmitButton } from "@/components/ui/submit-button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { listCompanyChoices, requirePagePermission } from "@/modules/identity/server";
import { listAgentCompanyMarkups } from "@/modules/masterdata/server";
import { getSetting } from "@/modules/settings/server";
import { one, SubNav } from "../ui";
import { saveAgentMarkupAction } from "./actions";

export const metadata: Metadata = { title: "Agent markup" };
const BASE = "/admin/master-data/agent-markup";

export default async function AgentMarkupPage({ searchParams }: PageProps<"/admin/master-data/agent-markup">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const [companies, markups, fallback] = await Promise.all([listCompanyChoices(actor), listAgentCompanyMarkups(), getSetting("pricing.default_markup_percent")]);
  const error = one(sp.error);

  return (
    <>
      <PageHeader
        title="Agent markup"
        description="The markup the system adds to every quotation for an Agent company. Agents never see costs or set a markup: they see the per-person rates that result. A company with no markup of its own gets the default from Settings."
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved. It applies to new quotations and to a Draft the next time it is saved.</Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mb-5">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      <Card title="Markup by company" description={`Percent added on top of cost. The default for a company with none set is ${Number(fallback)}% (Settings > Pricing).`}>
        {companies.length === 0 ? (
          <EmptyState title="No verified Agent companies yet">A company appears here once Head Office has verified it.</EmptyState>
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Company</th>
                <th className={TH}>Markup</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => {
                const own = markups.get(c.id);
                return (
                  <tr key={c.id} className="hover:bg-page">
                    <td className={TD}>
                      <span className="font-semibold">{c.name}</span>
                    </td>
                    <td className={TD}>{own === undefined ? <span className="text-muted">Default ({Number(fallback)}%)</span> : <span className="font-semibold tabular-nums">{own}%</span>}</td>
                    {canWrite ? (
                      <td className={TD}>
                        <form action={saveAgentMarkupAction} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="companyId" value={c.id} />
                          <label className="sr-only" htmlFor={`m-${c.id}`}>
                            Markup in percent for {c.name}
                          </label>
                          <input
                            id={`m-${c.id}`}
                            name="markupPercent"
                            inputMode="decimal"
                            defaultValue={own === undefined ? "" : String(own)}
                            placeholder={String(Number(fallback))}
                            className="h-10 w-24 rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                          />
                          <span className="text-sm text-muted">%</span>
                          <SubmitButton variant="secondary" pendingLabel="Saving…">
                            Save
                          </SubmitButton>
                          {own !== undefined ? (
                            <button type="submit" name="clear" value="1" className="text-sm font-semibold text-link hover:text-link-hover">
                              Use the default
                            </button>
                          ) : null}
                        </form>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </>
  );
}
