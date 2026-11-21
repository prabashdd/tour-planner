import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { searchGuides } from "@/modules/masterdata/server";
import { SubNav } from "../ui";

export const metadata: Metadata = { title: "Guides" };

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);

export default async function GuidesPage({ searchParams }: PageProps<"/admin/master-data/guides">) {
  await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const sp = await searchParams;
  const q = one(sp.q);
  const page = Math.max(Number(one(sp.page)) || 1, 1);
  const result = await searchGuides({ q, page });
  const input = "h-11 w-72 rounded-md border border-line-input bg-surface px-3 text-sm normal-case tracking-normal";
  return (
    <>
      <PageHeader title="Guides" description="National Guides with their languages. Only their name, contact and town are kept here." />
      <SubNav current="/admin/master-data/guides" />
      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Search
          <input name="q" defaultValue={q} placeholder="Name, guide number or town" className={input} />
        </label>
        <Button type="submit" variant="secondary">
          Search
        </Button>
        <Link href="/admin/master-data/guides" className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>
      {result.items.length === 0 ? (
        <EmptyState title="No guides match" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Name</th>
              <th className={TH}>Guide no.</th>
              <th className={TH}>Town</th>
              <th className={TH}>Languages</th>
              <th className={TH}>Phone</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((g) => (
              <tr key={g.id}>
                <td className={TD}>
                  {g.name}
                  {g.active ? "" : <span className="ml-2 text-xs text-muted">inactive</span>}
                </td>
                <td className={TD}>{g.guideNo}</td>
                <td className={TD}>{g.town ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>{g.languages || <span className="text-muted">-</span>}</td>
                <td className={TD}>{g.phone ?? <span className="text-muted">-</span>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath="/admin/master-data/guides" params={{ q }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
