import type { Metadata } from "next";
import Link from "next/link";
import { Button, LinkButton } from "@/components/ui/button";
import { EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS } from "@/modules/identity";
import { listCompanies, requirePagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Companies" };

const PAGE_SIZE = 20;
const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);

export default async function CompaniesPage({ searchParams }: PageProps<"/admin/companies">) {
  const actor = await requirePagePermission(PERMISSIONS.COMPANIES_MANAGE);
  const sp = await searchParams;
  const q = one(sp.q);
  const verified = one(sp.verified);
  const page = Math.max(Number(one(sp.page)) || 1, 1);
  const result = await listCompanies(actor, {
    q,
    verified: verified === "true" ? true : verified === "false" ? false : undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const control = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";

  return (
    <>
      <PageHeader
        title="Companies"
        description="The partner companies Agents work for. Companies added at registration wait here for verification."
        actions={<LinkButton href="/admin/companies/new">New company</LinkButton>}
      />
      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Search
          <input name="q" defaultValue={q} placeholder="Company name" className={`${control} w-64 normal-case tracking-normal`} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Verified
          <select name="verified" defaultValue={verified ?? ""} className={`${control} normal-case tracking-normal`}>
            <option value="">All</option>
            <option value="false">Waiting for verification</option>
            <option value="true">Verified</option>
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href="/admin/companies" className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>

      {result.items.length === 0 ? (
        <EmptyState title="No companies match">Try clearing the filters.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Company</th>
              <th className={TH}>Registration no.</th>
              <th className={TH}>Contact</th>
              <th className={TH}>Users</th>
              <th className={TH}>Status</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((c) => (
              <tr key={c.id} className="hover:bg-page">
                <td className={TD}>
                  <Link href={`/admin/companies/${c.id}`} className="font-bold text-link hover:text-link-hover">
                    {c.name}
                  </Link>
                </td>
                <td className={TD}>{c.registrationNumber ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>
                  {c.email ?? c.phone ?? <span className="text-muted">-</span>}
                </td>
                <td className={TD}>
                  {c.agentCount > 0 ? (
                    <Link href={`/admin/users?companyId=${c.id}`} className="font-semibold text-link hover:text-link-hover">
                      {c.agentCount}
                    </Link>
                  ) : (
                    <span className="text-muted">0</span>
                  )}
                </td>
                <td className={TD}>
                  <StatusBadge status={c.verified ? "confirmed" : "review"} label={c.verified ? "Verified" : "Pending verification"} />
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath="/admin/companies" params={{ q, verified }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
