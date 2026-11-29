import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AuthHeading } from "@/components/auth-layout";
import { chooseSplash, parseSplash, SPLASH_COOKIE } from "@/components/splash/designs";
import { Splash } from "@/components/splash/splash";
import { Alert } from "@/components/ui/layout";
import { safeNext } from "@/lib/form-state";
import { getCurrentUser } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNext(params.next) : undefined;
  const preview = typeof params.splash === "string" ? params.splash : undefined;
  if ((await getCurrentUser()) && !parseSplash(preview)) redirect(next ?? "/");
  // ADR 0039: the welcome screen, every visit or once per session (Settings); ?splash=ARCH previews a design.
  const [setting, frequency, jar] = await Promise.all([getSetting("system.splash_design"), getSetting("system.splash_frequency"), cookies()]);
  const quiet = params.signedout === "1" || params.idle === "1" || params.reset === "1" || params.registered === "1" || params.timeout === "1";
  const splash = chooseSplash(setting, preview, jar.has(SPLASH_COOKIE), frequency, quiet);

  return (
    <>
      {splash ? <Splash design={splash} /> : null}
      <AuthHeading title="Sign in" subtitle="Use the username or email you registered with." />
      <div className="mb-5 flex flex-col gap-3">
        {params.registered === "1" ? (
          <Alert tone="success">Thank you. Your registration was received. Head Office will verify your account and your company, and you can sign in after that.</Alert>
        ) : null}
        {params.reset === "1" ? <Alert tone="success">Your password was changed. Sign in with the new one.</Alert> : null}
        {params.signedout === "1" ? <Alert tone="info">You have been signed out.</Alert> : null}
        {params.idle === "1" ? <Alert tone="info">You were signed out because the system was not used for a while. Sign in to carry on where you were.</Alert> : null}
        {params.timeout === "1" ? <Alert tone="info">That sign-in timed out or could not be finished. Please sign in again.</Alert> : null}
      </div>
      <LoginForm next={next} />
    </>
  );
}
