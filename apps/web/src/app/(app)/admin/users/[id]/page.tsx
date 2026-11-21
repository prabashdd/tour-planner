import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { SelectField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, PageHeader } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { UserStatus } from "@/components/user-status";
import { displayName, PERMISSIONS, ROLE_LABELS, ROLES, type UserView } from "@/modules/identity";
import { getTeam, getUser, listCompanies, listManagers, requirePagePermission } from "@/modules/identity/server";
import { isDomainError } from "@/modules/shared";
import {
  assignCompanyAction,
  assignManagerAction,
  changeRoleAction,
  sendResetLinkAction,
  setActiveAction,
  verifyUserAction,
} from "../actions";
import { UserProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "User" };

async function loadUser(actor: Awaited<ReturnType<typeof requirePagePermission>>, id: string): Promise<UserView> {
  try {
    return await getUser(actor, id);
  } catch (error) {
    if (isDomainError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

export default async function UserPage({ params }: PageProps<"/admin/users/[id]">) {
  const actor = await requirePagePermission(PERMISSIONS.USERS_MANAGE);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await loadUser(actor, id);
  const isSelf = user.id === actor.id;

  const [managers, companies, team] = await Promise.all([
    user.role === "AGENT" ? listManagers(actor) : Promise.resolve([]),
    user.role === "AGENT" ? listCompanies(actor, { pageSize: 100 }) : Promise.resolve(null),
    user.role === "MANAGER" ? getTeam(actor, user.id) : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title={displayName(user)}
        description={`${user.username} · ${user.email}`}
        actions={<UserStatus user={user} />}
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/admin/users" className="font-semibold text-link hover:text-link-hover">
          ← All users
        </Link>
      </p>

      <div className="grid max-w-6xl gap-6 lg:grid-cols-2">
        <Card title="Account" description="Whether and how this person can sign in.">
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <dt className="text-muted">Role</dt>
              <dd>
                <StatusBadge status="finalized" label={ROLE_LABELS[user.role]} />
              </dd>
              <dt className="text-muted">Created</dt>
              <dd>{user.createdAt.toISOString().slice(0, 10)}</dd>
              <dt className="text-muted">Last sign-in</dt>
              <dd>{user.lastLoginAt ? user.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "Never"}</dd>
            </dl>

            {!user.verified ? (
              <ActionForm action={verifyUserAction}>
                <input type="hidden" name="id" value={user.id} />
                <p className="text-sm text-ink-2">This user registered themselves and is waiting for verification.</p>
                <div>
                  <SubmitButton pendingLabel="Verifying…">Verify user</SubmitButton>
                </div>
              </ActionForm>
            ) : null}

            {user.companyId && user.companyVerified === false ? (
              <p className="text-sm text-ink-2">
                Their company, {user.companyName}, is not verified yet, so they cannot sign in.{" "}
                <Link href={`/admin/companies/${user.companyId}`} className="font-semibold text-link hover:text-link-hover">
                  Open the company
                </Link>
              </p>
            ) : null}

            <ActionForm action={setActiveAction}>
              <input type="hidden" name="id" value={user.id} />
              <input type="hidden" name="active" value={user.active ? "false" : "true"} />
              <div>
                <SubmitButton variant="secondary" pendingLabel="Saving…">
                  {user.active ? "Deactivate (signs them out now)" : "Reactivate"}
                </SubmitButton>
              </div>
              {isSelf ? <p className="text-xs text-muted">You cannot deactivate your own account.</p> : null}
            </ActionForm>

            <ActionForm action={sendResetLinkAction}>
              <input type="hidden" name="id" value={user.id} />
              <div>
                <SubmitButton variant="secondary" pendingLabel="Sending…">
                  Send password reset link
                </SubmitButton>
              </div>
            </ActionForm>
          </div>
        </Card>

        <Card title="Role" description="A user who stops being an Agent loses their manager and company.">
          <ActionForm action={changeRoleAction}>
            <input type="hidden" name="id" value={user.id} />
            <SelectField label="Role" name="role" defaultValue={user.role} disabled={isSelf}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </SelectField>
            <div>
              <SubmitButton variant="secondary" pendingLabel="Saving…" className={isSelf ? "pointer-events-none opacity-50" : ""}>
                Change role
              </SubmitButton>
            </div>
            {isSelf ? <p className="text-xs text-muted">You cannot change your own role.</p> : null}
          </ActionForm>
        </Card>

        {user.role === "AGENT" ? (
          <>
            <Card title="Manager" description="The Manager who reviews this Agent's quotations.">
              <ActionForm action={assignManagerAction}>
                <input type="hidden" name="id" value={user.id} />
                <SelectField label="Manager" name="managerId" defaultValue={user.managerId ?? ""}>
                  <option value="">No manager</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </SelectField>
                <div>
                  <SubmitButton variant="secondary" pendingLabel="Saving…">
                    Save manager
                  </SubmitButton>
                </div>
              </ActionForm>
            </Card>
            <Card title="Company" description="The partner company this Agent works for.">
              <ActionForm action={assignCompanyAction}>
                <input type="hidden" name="id" value={user.id} />
                <SelectField label="Company" name="companyId" defaultValue={user.companyId ?? ""}>
                  <option value="">No company</option>
                  {companies?.items.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.verified ? "" : " (not verified)"}
                    </option>
                  ))}
                </SelectField>
                <div>
                  <SubmitButton variant="secondary" pendingLabel="Saving…">
                    Save company
                  </SubmitButton>
                </div>
              </ActionForm>
            </Card>
          </>
        ) : null}

        {user.role === "MANAGER" ? (
          <Card title="Team" description="Agents who report to this Manager. Assign them from each Agent's page.">
            {team.length === 0 ? (
              <p className="text-sm text-muted">No agents yet.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {team.map((agent) => (
                  <li key={agent.id}>
                    <Link href={`/admin/users/${agent.id}`} className="font-semibold text-link hover:text-link-hover">
                      {displayName(agent)}
                    </Link>{" "}
                    <span className="text-muted">{agent.companyName}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}

        <Card title="Details" className="lg:col-span-2">
          <UserProfileForm initial={{ id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone ?? "" }} />
        </Card>
      </div>
    </>
  );
}
