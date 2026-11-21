import { Suspense } from "react";
import { AuthLayout, FormSkeleton } from "@/components/auth-layout";

// Pages here read the request (search params, the session cookie), so they stream in behind a boundary
// while the branded frame is already on screen.
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthLayout>
      <Suspense fallback={<FormSkeleton />}>{children}</Suspense>
    </AuthLayout>
  );
}
