import type { Metadata } from "next";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { AuthHeading } from "@/components/auth-layout";
import { safeNext } from "@/lib/form-state";
import { currentChallenge } from "@/modules/identity/server";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Two-step sign-in" };

/** "ABCD EFGH ..." so the key is easy to type into an authenticator app by hand. */
const grouped = (secret: string) => secret.replace(/(.{4})/g, "$1 ").trim();

export default async function VerifyPage({ searchParams }: PageProps<"/login/verify">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNext(params.next) : undefined;
  const challenge = await currentChallenge();
  if (!challenge) redirect("/login?timeout=1");

  if (challenge.mode === "VERIFY") {
    return (
      <>
        <AuthHeading title="Enter your code" subtitle={`Open your authenticator app and type the 6-digit code for Serene Travels (${challenge.username}).`} />
        <VerifyForm next={next} enrol={false} />
      </>
    );
  }

  // The QR code is drawn here on the server: the key never goes to a third party.
  const qr = await QRCode.toString(challenge.otpauth!, { type: "svg", margin: 1, width: 192, errorCorrectionLevel: "M" });
  return (
    <>
      <AuthHeading title="Set up two-step sign-in" subtitle="Your password is right. To keep the account safe, every sign-in now also needs a code from an authenticator app on your phone." />
      <ol className="mb-6 flex list-decimal flex-col gap-3 pl-5 text-sm text-ink-2">
        <li>Install an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or Authy.</li>
        <li>In the app, add an account and scan this picture.</li>
      </ol>
      <div className="mb-3 flex justify-center">
        <div role="img" aria-label="QR code for the authenticator app" className="rounded-lg border border-line bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
      </div>
      <p className="mb-6 text-center text-xs text-muted">
        Cannot scan it? In the app choose to enter a key and type: <span className="font-mono font-semibold text-ink">{grouped(challenge.secret!)}</span>
      </p>
      <p className="mb-3 text-sm text-ink-2">3. Type the 6-digit code the app shows now to finish.</p>
      <VerifyForm next={next} enrol />
      <p className="mt-6 text-center text-xs text-muted">If you lose your phone, Head Office can reset this so you can set it up again.</p>
    </>
  );
}
