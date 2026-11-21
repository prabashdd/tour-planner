import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { CompanyForm } from "../company-form";

export const metadata: Metadata = { title: "New company" };

export default async function NewCompanyPage() {
  await requirePagePermission(PERMISSIONS.COMPANIES_MANAGE);
  return (
    <>
      <PageHeader title="New company" description="Companies you add are verified straight away." />
      <Card>
        <CompanyForm />
      </Card>
    </>
  );
}
