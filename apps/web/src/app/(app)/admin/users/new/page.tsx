import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { listCompanies, requirePagePermission } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { CreateUserForm } from "./create-user-form";

export const metadata: Metadata = { title: "New user" };

export default async function NewUserPage() {
  const actor = await requirePagePermission(PERMISSIONS.USERS_MANAGE);
  const [companies, minPasswordLength] = await Promise.all([
    listCompanies(actor, { pageSize: 100 }),
    getSetting("auth.password_min_length"),
  ]);
  return (
    <>
      <PageHeader title="New user" description="Users you create are verified straight away." />
      <Card>
        <CreateUserForm companies={companies.items.map((c) => ({ id: c.id, name: c.name }))} minPasswordLength={minPasswordLength} />
      </Card>
    </>
  );
}
