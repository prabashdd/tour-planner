import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { PERMISSIONS } from "@/modules/identity";
import { getTeam, listManagers, requirePagePermission } from "@/modules/identity/server";
import { getTeamPolicy, listTeamPolicies } from "@/modules/quotation/server";
import { saveTeamPolicyAction } from "./actions";

export const metadata: Metadata = { title: "Review policy" };

const input = "h-11 w-full rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

/** FR-10.1: whether each team's quotations need a Manager's review. The company rule is a markup below the threshold in Settings. */
export default async function ReviewPolicyPage() {
  const actor = await requirePagePermission(PERMISSIONS.SETTINGS_MANAGE);
  const [managers, policies, company] = await Promise.all([listManagers(actor), listTeamPolicies(actor), getTeamPolicy(null)]);
  const teams = await Promise.all(managers.map(async (m) => ({ ...m, agents: (await getTeam(actor, m.id)).length })));
  return (
    <>
      <PageHeader
        title="Quotation review policy"
        description={`By default a quotation with a markup below ${company.thresholdPercent}% must be reviewed by the Agent's Manager before it can be finalized. Here each team can instead always be reviewed, never be reviewed, or have its own threshold.`}
      />
      <p className="-mt-3 mb-6 text-sm text-muted">
        The company threshold is a setting:{" "}
        <Link href="/admin/settings?group=pricing" className="font-semibold text-link hover:text-link-hover">
          Settings, Pricing
        </Link>
        . Agents with no Manager send their quotations to Head Office.
      </p>
      {teams.length === 0 ? (
        <EmptyState title="No Managers yet">Create a Manager under Users, then assign Agents to them.</EmptyState>
      ) : (
        <div className="flex max-w-4xl flex-col gap-4">
          {teams.map((m) => {
            const p = policies.find((x) => x.managerId === m.id);
            return (
              <Card key={m.id} title={m.name} description={`${m.agents} agent${m.agents === 1 ? "" : "s"} on this team`}>
                <ActionForm action={saveTeamPolicyAction} className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_11rem_auto]">
                  <input type="hidden" name="managerId" value={m.id} />
                  <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                    Review
                    <select name="mode" defaultValue={p?.mode ?? "RULE"} className={input}>
                      <option value="RULE">When the markup is below the threshold</option>
                      <option value="ALWAYS">Always</option>
                      <option value="NEVER">Never</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                    Own threshold (%)
                    <input name="thresholdPercent" inputMode="decimal" defaultValue={p?.thresholdPercent ?? ""} placeholder={String(company.thresholdPercent)} className={input} />
                  </label>
                  <SubmitButton>Save</SubmitButton>
                </ActionForm>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
