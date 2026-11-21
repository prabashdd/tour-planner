import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthHeading } from "@/components/auth-layout";
import { Alert } from "@/components/ui/layout";
import { safeNext } from "@/lib/form-state";
import { getCurrentUser } from "@/modules/identity/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNext(params.next) : undefined;
  if (await getCurrentUser()) redirect(next ?? "/");

  return (
    <>
      <AuthHeading title="Sign in" subtitle="Use the username or email you registered with." />
      <div className="mb-5 flex flex-col gap-3">
        {params.registered === "1" ? (
          <Alert tone="success">Thank you. Your registration was received. Head Office will verify your account and your company, and you can sign in after that.</Alert>
        ) : null}
        {params.reset === "1" ? <Alert tone="success">Your password was changed. Sign in with the new one.</Alert> : null}
        {params.signedout === "1" ? <Alert tone="info">You have been signed out.</Alert> : null}
      </div>
      <LoginForm next={next} />
    </>
  );
}
