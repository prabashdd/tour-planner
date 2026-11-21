import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { ROLE_LABELS } from "@/modules/identity";
import { getOwnProfile, requireUser } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { PasswordForm, ProfileForm } from "./account-forms";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const [profile, minPasswordLength] = await Promise.all([getOwnProfile(user), getSetting("auth.password_min_length")]);

  return (
    <>
      <PageHeader title="My account" description="Your details and password." />
      <div className="mb-6 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted">Role</span>
        <StatusBadge status="finalized" label={ROLE_LABELS[user.role]} />
        <span className="text-muted">Username</span>
        <span className="font-semibold">{user.username}</span>
      </div>
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <Card title="Your details">
          <ProfileForm initial={profile} />
        </Card>
        <Card title="Change password" description="You will stay signed in here and be signed out everywhere else.">
          <PasswordForm minPasswordLength={minPasswordLength} />
        </Card>
      </div>
    </>
  );
}
