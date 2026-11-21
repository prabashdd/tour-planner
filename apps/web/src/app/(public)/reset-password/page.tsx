import type { Metadata } from "next";
import Link from "next/link";
import { AuthHeading } from "@/components/auth-layout";
import { Alert } from "@/components/ui/layout";
import { getSetting } from "@/modules/settings/server";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  if (!token) {
    return (
      <>
        <AuthHeading title="Choose a new password" />
        <Alert tone="error">This link is incomplete. Open the link from the email again, or ask for a new one.</Alert>
        <p className="mt-5 text-center text-sm">
          <Link href="/forgot-password" className="font-semibold text-link hover:text-link-hover">
            Ask for a new link
          </Link>
        </p>
      </>
    );
  }
  const minPasswordLength = await getSetting("auth.password_min_length");
  return (
    <>
      <AuthHeading title="Choose a new password" subtitle="You will be signed out everywhere and can sign in with the new password." />
      <ResetForm token={token} minPasswordLength={minPasswordLength} />
    </>
  );
}
