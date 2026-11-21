import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, Button } from "@/components/ui/button";
import { EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { UserStatus } from "@/components/user-status";
import { displayName, isRole, PERMISSIONS, ROLE_LABELS, ROLES } from "@/modules/identity";
import { listUsers, requirePagePermission } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Users" };

const PAGE_SIZE = 20;
const flag = (v: unknown): boolean | undefined => (v === "true" ? true : v === "false" ? false : undefined);
const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  const actor = await requirePagePermission(PERMISSIONS.USERS_MANAGE);
  const sp = await searchParams;
  const q = one(sp.q);
  const roleParam = one(sp.role);
  const verified = one(sp.verified);
  const active = one(sp.active);
  const companyId = one(sp.companyId);
  const page = Math.max(Number(one(sp.page)) || 1, 1);

  const result = await listUsers(actor, {
    q,
    role: roleParam && isRole(roleParam) ? roleParam : undefined,
    verified: flag(verified),
    active: flag(active),
    companyId,
    page,
    pageSize: PAGE_SIZE,
  });

  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
  return (
    <>
      <PageHeader
        title="Users"
        description="Everyone who can sign in: Head Office, Managers and Agents. Self-registered users wait here for verification."
        actions={<LinkButton href="/admin/users/new">New user</LinkButton>}
      />

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Search
          <input name="q" defaultValue={q} placeholder="Name, username or email" className={`${select} w-64 normal-case tracking-normal`} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Role
          <select name="role" defaultValue={roleParam ?? ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Verified
          <select name="verified" defaultValue={verified ?? ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All</option>
            <option value="false">Waiting for verification</option>
            <option value="true">Verified</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Status
          <select name="active" defaultValue={active ?? ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All</option>
            <option value="true">Active</option>
            <option value="false">Deactivated</option>
          </select>
        </label>
        {companyId ? <input type="hidden" name="companyId" value={companyId} /> : null}
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href="/admin/users" className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>

      {result.items.length === 0 ? (
        <EmptyState title="No users match">Try clearing the filters.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Name</th>
              <th className={TH}>Role</th>
              <th className={TH}>Company</th>
              <th className={TH}>Manager</th>
              <th className={TH}>Status</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((user) => (
              <tr key={user.id} className="hover:bg-page">
                <td className={TD}>
                  <Link href={`/admin/users/${user.id}`} className="font-bold text-link hover:text-link-hover">
                    {displayName(user)}
                  </Link>
                  <div className="text-xs text-muted">
                    {user.username} · {user.email}
                  </div>
                </td>
                <td className={TD}>
                  <StatusBadge status={user.role === "ADMIN" ? "progress" : user.role === "MANAGER" ? "finalized" : "draft"} label={ROLE_LABELS[user.role]} />
                </td>
                <td className={TD}>{user.companyName ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>{user.managerName ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>
                  <UserStatus user={user} />
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination
        basePath="/admin/users"
        params={{ q, role: roleParam, verified, active, companyId }}
        page={result.page}
        pageSize={result.pageSize}
        total={result.total}
      />
    </>
  );
}
