import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-layout";
import { listCompanyLookup } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Register" };

export default async function RegisterPage() {
  const [companies, minPasswordLength] = await Promise.all([listCompanyLookup(), getSetting("auth.password_min_length")]);
  return (
    <>
      <AuthHeading title="Register as an agent" subtitle="Head Office reviews every new registration before the account can be used." />
      <RegisterForm companies={companies} minPasswordLength={minPasswordLength} />
    </>
  );
}
