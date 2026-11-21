import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { Card, PageHeader } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { PERMISSIONS, type CompanyView } from "@/modules/identity";
import { getCompany, requirePagePermission } from "@/modules/identity/server";
import { isDomainError } from "@/modules/shared";
import { verifyCompanyAction } from "../actions";
import { CompanyForm } from "../company-form";

export const metadata: Metadata = { title: "Company" };

export default async function CompanyPage({ params }: PageProps<"/admin/companies/[id]">) {
  const actor = await requirePagePermission(PERMISSIONS.COMPANIES_MANAGE);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  let company: CompanyView;
  try {
    company = await getCompany(actor, id);
  } catch (error) {
    if (isDomainError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  return (
    <>
      <PageHeader
        title={company.name}
        actions={<StatusBadge status={company.verified ? "confirmed" : "review"} label={company.verified ? "Verified" : "Pending verification"} />}
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/admin/companies" className="font-semibold text-link hover:text-link-hover">
          ← All companies
        </Link>
        {company.agentCount > 0 ? (
          <>
            {" · "}
            <Link href={`/admin/users?companyId=${company.id}`} className="font-semibold text-link hover:text-link-hover">
              {company.agentCount} {company.agentCount === 1 ? "user" : "users"}
            </Link>
          </>
        ) : null}
      </p>

      <div className="grid max-w-5xl gap-6">
        {!company.verified ? (
          <Card title="Verification" description="Agents of this company cannot sign in until Head Office verifies it.">
            <ActionForm action={verifyCompanyAction}>
              <input type="hidden" name="id" value={company.id} />
              <div>
                <SubmitButton pendingLabel="Verifying…">Verify company</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ) : null}
        <Card title="Details">
          <CompanyForm
            initial={{
              id: company.id,
              name: company.name,
              address: company.address ?? "",
              registrationNumber: company.registrationNumber ?? "",
              phone: company.phone ?? "",
              email: company.email ?? "",
            }}
          />
        </Card>
      </div>
    </>
  );
}
