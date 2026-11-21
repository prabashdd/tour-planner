import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-layout";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading title="Forgot your password?" subtitle="Enter your username or email and we will send you a link to choose a new one." />
      <ForgotForm />
    </>
  );
}
