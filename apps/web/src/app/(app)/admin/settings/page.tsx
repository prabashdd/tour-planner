import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission, userDisplayNames } from "@/modules/identity/server";
import { SETTING_GROUPS, findDefinition, groupIsAdminOnly, toFormValue, type SettingGroupId } from "@/modules/settings";
import { listSettingChanges, listSettings } from "@/modules/settings/server";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);

export default async function SettingsPage({ searchParams }: PageProps<"/admin/settings">) {
  const actor = await requirePagePermission(PERMISSIONS.SETTINGS_MANAGE);
  const sp = await searchParams;
  // Some groups (Google services, with the API keys) are for the administrator role only.
  const isAdmin = actor.role === "ADMIN";
  const groups = SETTING_GROUPS.filter((g) => isAdmin || !g.adminOnly);
  const requested = one(sp.group);
  const group = groups.find((g) => g.id === requested) ?? groups[0]!;

  const [rows, allChanges] = await Promise.all([listSettings(), listSettingChanges(30)]);
  const changes = allChanges.filter((c) => isAdmin || !groupIsAdminOnly(findDefinition(c.key)?.group)).slice(0, 15);
  const names = await userDisplayNames(actor, changes.map((c) => c.actor));
  // Only this group's rows go to the page (a key's status is not for another group's form).
  const groupRows = rows.filter((r) => findDefinition(r.key)?.group === group.id).map(({ key, value, version, isDefault, secret }) => ({ key, value, version, isDefault, secret }));

  return (
    <>
      <PageHeader title="Settings" description="Business rules and rates that Head Office can change without a software release. Every change is recorded." />

      <nav aria-label="Settings groups" className="mb-6 flex flex-wrap gap-2">
        {groups.map((g) => (
          <Link
            key={g.id}
            href={`/admin/settings?group=${g.id}`}
            aria-current={g.id === group.id ? "page" : undefined}
            className={`inline-flex h-10 items-center rounded-md border px-4 text-sm font-semibold ${
              g.id === group.id ? "border-brand bg-brand-tint text-brand-ink" : "border-line bg-surface text-ink-2 hover:bg-divider"
            }`}
          >
            {g.label}
          </Link>
        ))}
      </nav>

      <Card title={group.label} description={group.description}>
        <SettingsForm group={group.id as SettingGroupId} rows={groupRows} />
      </Card>

      <h2 className="mb-3 mt-10 text-base font-bold">Recent changes</h2>
      {changes.length === 0 ? (
        <p className="text-sm text-muted">Nothing has been changed yet: every setting still has its starting value.</p>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>When (UTC)</th>
              <th className={TH}>Who</th>
              <th className={TH}>Setting</th>
              <th className={TH}>From</th>
              <th className={TH}>To</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((c, i) => {
              const def = findDefinition(c.key);
              // A key is never shown: the history says only "set" or "not set".
              const show = (v: unknown) => (def?.type === "secret" ? (typeof v === "string" ? v : "-") : def && (typeof v === "string" || typeof v === "number" || typeof v === "boolean") ? toFormValue(def, v) || "(empty)" : "-");
              return (
                <tr key={`${c.key}-${c.at.toISOString()}-${i}`}>
                  <td className={TD}>{c.at.toISOString().slice(0, 16).replace("T", " ")}</td>
                  <td className={TD}>{names.get(c.actor) ?? c.actor}</td>
                  <td className={TD}>{def?.label ?? c.key}</td>
                  <td className={TD}>{show(c.from)}</td>
                  <td className={TD}>{show(c.to)}</td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}
